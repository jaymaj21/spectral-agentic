# Spectral private development checkpoint

2026-12-27 — initial pass (before week 1)

Goal: rich explanations that do not alter compiler-visible source. Work only in
the transferred jmtools layout; no publishing, push, local PC access or external
services. All 145 baseline hashes verified first. Original transfer SHA-256:
287617984f2b10b704f10a9b3916444b4df63ee8d0292960bc549ad456fc98c7.

## Pass 1: fail-safe stale companions

Two pre-fix regressions demonstrated stale source on reopen and an actual
overwrite after external source change while open. The fix compares metadata
with authoritative source, preserves older companion bytes in unique recovery
HTML, and opens current source without attempting ambiguous note relocation.
A DOM projection check also detects a stale layer whose metadata misleadingly
matches current source. External edits invalidate the open rich view; its
latest draft is preserved separately and canonical/source writes are refused.
A normalized-unchanged projection no longer causes annotation-only source
rewrites. Message edits are serialized per view and messages from superseded
views are rejected.

Tests: node check-spectral.cjs passed 8/8 groups (40 web tests, six Tcl scripts,
24 loopback TCP checks). Seven new Node host-adapter cases use real disposable
files and production provider methods. They cover stale companions on reopen,
external edits, misleading metadata, representative unchanged whitespace bytes,
ambiguous anchors, cancelled save, and intentional source edits. npm run lint
passed. These are not live GUI tests.

Cloud optional baseline: browser launcher missing its executable; Tk lacks
xvfb-run/display/wish; VS Code desktop executable missing. Windows original
11/11 groups passed according to Jayanta; not independently rerun.

## Next focused pass

Add real host/browser regression cases for the two external-edit scenarios and
undo/reopen behavior; run those if a private usable executable becomes available.
Improve source byte fidelity through DOM: separate strict compiler-visible
projection from display normalization. Begin with LF/CRLF, tabs, whitespace,
blank lines, Unicode, missing final newline, and note-only edits; add explicit
tests showing intentional whitespace edits are saved. Investigate source changes
during in-flight WorkspaceEdit and cancellation. Do not automatically relocate
ambiguous notes; design explicit recovery/review later. Continue core tests if
GUI is unavailable, and keep reporting Windows requirements.

Recovery: original transfer plus cumulative patch reconstructs source; full
source ZIP is an independent checkpoint. The original immutable manifest stays
unchanged, so verify BASELINE.sha256 only against original, not patched source.

## Pass 2 (27 Dec): ordinary VS Code Ctrl+S safety

The generic onDidSaveTextDocument handler wrote the companion from cached rich
state, including after the rich tab was closed. Four regression cases reproduced
the actual registered save listener before changing it. The listener now never
writes the canonical companion. Explicit rich saves retain their previous
behavior. Ordinary source saves preserve exact companion bytes and source,
recover acknowledged dirty rich drafts to separate HTML, and warn once for
unchanged stale source. Disposing a rich tab removes stale cached state.
No automatic anchor merge is attempted. The prior stale-companion recovery
still protects notes when reopening. Real native host regression added to
test/extension-host.js for subsequent Windows verification; cloud cannot launch
VS Code. Core now 44 web tests, six Tcl suites, 24 TCP checks, all 8 groups pass.

Next priority: compiler-visible byte fidelity through DOM, and an explicit
review/reconciliation workflow for archived notes. Develop the Spectral HTML
diff/merge tool as a separate tested product track with semantic editor-div
representation, independent source/annotation differences and three-way
conflict visibility. No publishing or local PC access.

## Pass 3 (27 Dec): smart rich reopen preview

Reopening after a plain-source edit now attempts bounded smart reconciliation
rather than immediately discarding all visible enrichment. The original HTML is
copied byte-for-byte to a unique recovery file; canonical companion is unchanged
until explicit rich save. A balanced-markup parser verifies old and candidate
source projections. Unique unchanged annotated lines and indivisible multiline
blocks transport across other source edits; duplicate anchors require unique
context and unchanged multiplicity. A same-line replacement inside plain text
can preserve a unique marked anchor and adjacent note. Unresolved blocks are
counted, not guessed; recovery path appears in the warning. An explicit
single source-wrapper shell may be retained without cloning multiline style
annotations. The actual webview separately checks its own projection and falls
back if different.

Six new production reopen tests pass (50 web tests, eight supported suites);
six independently parsed lxml DOM examples match the latest source projection.
Actual browser and native VS Code tests added, but both launch attempts fail
because cloud executables are missing. Complex multiple source wrappers and
extra formatting-only line breaks (including the supplied k-d tree walkthrough)
remain safely unsupported; no automatic arbitrary DOM merge is claimed.
Next build the semantic HTML diff/merge representation for multi-wrapper
walkthroughs and strict byte-preserving projection, with reviewable conflicts.

## 2026-12-27 23:56 UTC — actual kdtree multi-section smart reopen

Jayanta reproduced the bounded merge fallback on the real kdtree walkthrough. The editor has six separate explicitly tagged source spans and seventeen zero-projection graphic/control spans, plus formatting-only line breaks. The saved HTML and canonical source match the actual renderer's normalization, not the previous strict raw line projection. Reconciliation now recognizes and verifies multiple structural source wrappers, associates section boundaries using unique stable anchors (including a narrowly validated header replacement), preserves unchanged sections and zero-projection siblings intact, and transports a contiguous source edit through layout-only blank lines before the existing conservative rich-anchor merge. The original companion stays archived byte-for-byte; explicit rich save preserves exact source bytes. Ambiguous section boundaries/unsupported markup still fall back and report recovery.

Six real-fixture production host-adapter cases (insertion, replacement, deletion, prepend, append, section heading replacement) now pass. Independently parsed lxml DOM verifies every case reproduces the latest source under existing renderer normalization, retains all 24 note elements and 21 SVG elements identically; some changed or formatting-only line blocks remain unresolved (0/1/1/0/5/1), so no claim of arbitrary semantic merge. All 56 web tests and 8 supported core groups pass, optional browser and native host tests added but launch unavailable; Windows user verification pending. Next: general editor-div DOM mapping and review/repair of ambiguous annotations, preserve source bytes in all edit operations, avoid layout-specific overfitting.

## 2026-12-28 00:27 UTC — truthful save and recovery notifications

Jayanta reported the kdtree merge appears correct on his Windows installation, but saw confusing source-save failure and recovered-draft messages. The save lifecycle now distinguishes an unconfirmed source save from a proven concurrent/earlier save (exact UTF-8 disk bytes, optional BOM, unchanged document text). A real unconfirmed save leaves the canonical companion untouched, recovers the acknowledged rich-view snapshot, warns accurately, and returns failure to command clients; independently verified save proceeds. A closed rich tab recovers its unsaved host snapshot once and removes cached state. A later ordinary save mentions recovery only if that operation actually wrote a new snapshot, not because an old promise exists. Explicit rich save clears stale recovery state and startup hydration no longer sends a synthetic edit. Normal stale-source notice and zero-unresolved reconciliation are informational instead of failure warnings; unresolved rich material still warns. Four new regression cases failed before fix and pass now, including real cancellation and confirmed false result, explicit commit and closed-view recovery. Native Windows symptom was user-reported, the precise timing is not established. No source safeguard weakened.

## 2026-12-28 00:30 scheduled pass — source byte fidelity for deliberate rich edits

The previous host guarded annotation-only changes, but any changed projection still replaced the entire source with legacy normalized text (e.g. lost Python leading blank lines/indentation, trimmed trailing whitespace, collapsed blank runs, changed nonbreaking/invisible literal characters, or removed final newline). Five production save regressions in Python, Java, JS and Rust plus ambiguous NBSP deletion failed before the fix. The new dependency-free origin map in lib/sourceProjection.js mirrors the renderer projection, tracks raw UTF-16 spans, uses a bounded Myers edit script and verifies exact replay; source reconstruction retains untouched bytes and uniform EOL style. Inserts near hidden boundaries require uniquely verified placement; changed leading/trailing line boundaries must not move existing indentation or trailing whitespace to another line. Ambiguous hidden-character/whitespace edits are refused with a recoverable rich draft and negative save acknowledgement, preserving canonical companion and source; undo or plain-source editing remains possible. Legacy projection cannot express every precise whitespace operation, and exact source edits at such boundaries should use the plain editor. This is not a full lossless DOM/source mapping. WorkspaceEdit still replaces reconstructed full document; incremental/version-safe edit ranges are future work.

12 new tests (5 host regressions and 7 unit/property groups), all pass; 72 web tests and 8 supported core groups, lint and independent kdtree lxml audit pass. 4096 deterministic origin cases and 4096 edit-script replays checked. The added native host actual rich edit test is not runnable in cloud due missing desktop. Next: structural source/annotation mapping and explicit review/repair, including stable edited-line anchors, before broader tool parity. Continue independent product roadmap.

## 2026-12-28 01:00 scheduled pass — structural line identity and reconciliation review

Rich re-open now recognizes explicitly marked source-line wrappers with stable IDs (spectral-line, spectral-source-line, data-spectral-role=source-line, legacy kd-line). A uniquely aligned changed line keeps its identity and exact uniquely matched inner rich spans. Changed, ambiguous, reordered or overlapping spans and notes without a single coherent anchor remain recoverable; never choose one side of a previously two-sided annotation after the other becomes ambiguous. Generic annotation spans are not misclassified as structural. Retained annotations on edited lines are flagged for semantic review, not assumed current.

The recovery notice now creates a bounded inert Markdown report when fragments are unresolved or retained on changed lines, or the whole layout is unverifiable. The report lists old projection-relative positions (with section/source-start hints), candidate new text, stable IDs, types, note previews, exact fragment hashes and original recovery filename, with a user-initiated Review annotations action. Unknown content remains in the exact original HTML; no automatic reattachment or canonical overwrite. Source unchanged by preview; no script/markup execution in the report. Five production regressions failed before fix and now pass, plus two edge-case groups for ambiguous inline attachments and inert review text. 79 web tests, 8 supported core groups, independent kdtree DOM audit verifies all 24 notes and 21 SVGs and additionally stable L4/L26 IDs on changed lines/section headings (unresolved counts 0/1/1/0/3/0). Native host regression extended, desktop still unavailable.

Integrated Jayanta's delivered SIP/1 insertion-only design, JSON schema, examples, generator/validator and verified manifest in development_tools/spectral-protocol, linked from legacy remote-control documentation. 30 example frames and 11 invalid-shape tests; no command dispatch change, no implemented security claim. Next: general semantic editor-div inventory and source-vs-annotation native diff tooling, explicit guided reattachment/three-way merge, incremental/version-safe edits and full suite roadmap.

## 2026-12-28 01:30 scheduled pass — native headless semantic diff

First usable read-only Spectral HTML native semantic diff: node spectral-diff.cjs LEFT.html RIGHT.html [--left-source LEFT.js --right-source RIGHT.js] [--json] [--exit-code]. A bounded inert lexical tree parser inventories the editor div (source wrappers, visible formatting, notes, SVG/media/attachments/links, comments and opaque elements). Compare actual supplied UTF-8 source file bytes separately from declared metadata or projection-only text, report stale metadata/projection warnings, bounded exact edit hunks/hashes, distinct projection UTF-16 vs raw source range/Unicode scalar/byte positions. Rich identity by unique stable IDs, anchors/context, exact unchanged subtrees, semantic content; flag context/anchor/zero-width order changes, separate attribute/serialization changes, add/remove, duplicate/ambiguous groups without arbitrary matching. Raw subtree hashes and editor-fragment ranges retained for future merge; bounded presentation attribute/note previews, no base64 dumps, no script execution/network or file writes. Strict bounded parser is not a complete browser parser/sanitizer; unsupported/malformed or unverified cases explicitly diagnosed. No automatic merge yet.

19 new semantic-diff test groups, 98 web tests total, 8 supported core groups. Actual kdtree inventory independently checked by lxml: 483 records, all 24 notes and 21 SVGs; a note payload and SVG width change yield exactly 481 unchanged records, two rich modifications and zero ambiguous groups with source bytes unchanged. Actual changed-source kdtree comparison separates source edits and note-context review, stable L4 ID retained. CLI disposable files unchanged, exact LF/CRLF comparison, correct exit states, malformed/opaque and inert scripts tests. Prior independent kdtree reconciliation audit maintained. Native desktop/browser/Tk availability unchanged. Documentation SEMANTIC_DIFF.md and examples include limitations.

Integrated latest verified SIP/1 revision 2 + AI command client guide package (save by current name, familiar index grammar, secure design only) into shared development_tools/spectral-protocol; links from both web and Tcl client docs. 44 wire example frames, 12 protocol documentation frames, 12 AI-client templates, 20 invalid shapes rejected. No server/client runtime changes. Next: construct native 3-way semantic classification of independently edited source and rich annotations against a base, explicit conflicts, safe preview/roundtrip merge; keep source authority and avoid arbitrary identity guesses. Later native UI and SIP implementation.

## 2026-12-28 02:00 scheduled pass — native three-way planning

Added spectral-merge-plan.cjs and lib/semanticThreeWay.js for read-only
base/left/right analysis of the actual editor fragments and separate source
files. Bounded base-relative source edit scripts verify exact replay;
identical edits deduplicate, disjoint edits yield a speculative source-only
UTF-8 candidate preserving raw whitespace and line endings, and overlapping
edits/competing insertions report explicit conflicts without conflict
markers. Actual source file hashes required for a candidate. Rich decisions
use all ancestor correspondences, including unchanged; compare separate
annotation payload versus anchor/context, classify identical/independent
edits, competing edits, deletions, additions, order and ambiguous identity.
Exact raw fragment hashes/ranges and bounded previews support future assembly.
Structural, weak identity, stale context, and new placement require review.
No HTML merge, source write or automatic commit; all plans mergeReady=false.
Documented CLI and limitations in SEMANTIC_DIFF.md.

14 new test groups: 112 web tests total. Real kdtree code edit on one
branch and independent note change on the other preserves exact proposed
source and identifies one-sided note change for review; competing source
edits, note edits/deletions/additions, duplicate anchors and order conflicts,
stale/malformed HTML, Unicode/CRLF fidelity and actual read-only CLI tested.
Next: deterministic selection of raw fragment edits and source reanchoring
in a safe preview; verify full reconstructed DOM/source projection, preserve
unclassified markup, expose explicit conflict choices and no canonical
writes until approved. GUI/native prerequisites still unverified; keep SIP/1
AI guide synced when implementing secure command handlers later.

## 2026-12-28 02:30 scheduled pass — first verified rich assembly preview

Added spectral-merge-preview.cjs and lib/semanticMergePreview.js: inert,
bounded raw editor-fragment assembly against three actual source files.
Either branch can act as carrier if its source exactly equals the
candidate; donor must have unchanged ancestor source. Require every
donor editor byte difference to be exactly replayable by verified
atomic source-neutral annotation subtree replacements. Verify base,
donor and carrier identities/digests and non-overlap; refuse
unaccounted markup, additions/removals, reorder, weak or conflicting
payloads and unsupported source-composition cases. Preserve all
carrier bytes outside selected replacement ranges; re-inventory
candidate and prove projection, record order, anchors, selected and
untouched own-tag/atomic digests. Changed source context is reviewable.
Return inert JSON fragment + SHA and proof, no complete HTML or writes;
requiresReview=true, mergeReady=false, not a sanitizer.

11 new test groups (123 total), actual kdtree code/independent note
merge preview, all 24 notes (one changed), 21 SVGs identical, L4
retained and exact other carrier bytes. Independent lxml production
CLI audit passes. Tests include reversible orientation, duplicate
same changes, conflict/unsupported/hidden-markup refusal, tampered
ranges and digest, CLI leaves six inputs untouched. Next: richer
explicit selection/review, safe merge of disjoint source branches with
strict source reanchoring and raw coverage, supported annotation
addition/deletion and final complete companion preview. No approved
canonical commit path yet. Keep secure command/AI handoff on roadmap.

## 2026-12-28 03:00 scheduled pass — bounded annotation addition/removal

Extended verified rich merge preview: atomic source-neutral new and removed
annotations with stable unique IDs; exact donor skeleton proof after stripping
new subtrees and applying verified replacements/removals to ancestor.
Map new gap back to ancestor, refuse changed fragment boundaries; unique
two-sided raw context in carrier including endpoint affinity, candidate
record exact hash/anchor/raw position and order verification. Contiguous new
annotations preserve donor order. Removed annotation needs exact retained
payload plus unchanged context or proven already-removed identity.
Deduplicate identical additions/removals, refuse ambiguous/anonymous adds
and removals, changed anchors, overlapping actions and unexplained markup.
No canonical files written. Existing exact carrier outside-edits guarantee
maintained; all previews require review.

7 new test groups (130 total), real kdtree independent L4 code edit and new
L100 note yields 25 notes (all 24 originals identical), 21 SVGs unchanged,
exact remaining carrier bytes/source projection. Independent lxml production
CLI insertion and replacement audits pass. Next: disjoint source edits on both
branches, with verified lossless carrier reanchoring; explicit conflict choices,
complete companion serialization, then UI. SIP/1 guide retained.

## 2026-12-28 03:30 scheduled pass — reversible dual-source preview

Both independently source-changing branches can now produce a verified
bounded preview when all source changes are unambiguous literal text-node
edits. Map bounded projected source hunks through origins and visible DOM
text raw ranges, reject entities, multiline, hidden whitespace, tag
crossings and ambiguous gaps. Rebase ancestor/left/right to exact composed
source; reverse each rebase to byte-identical original editor fragment,
verify every rich record own-tag/atomic digest and ordering. Then reuse
exact donor skeleton, atomic replacement/add/remove, candidate inventory
and projection checks. JSON sourceCandidate and three rebase edit digest
lists; all transferred note contexts review required. No canonical write,
not a general lossless DOM parser or complete companion.
4 additional tests (134 total), plus prior refusal changed to positive
dual literal composition. Actual kdtree L4 and L100 independent code
changes and one note edit, all 24 notes (one changed) and 21 SVGs
retained, independently verified lxml CLI audit. Next: complete inert
companion envelope and explicit review choices, with raw out-of-div
metadata/shell policy and preview validation. Secure command guide stays.

## 2026-12-28 04:00 scheduled pass — complete companion text preview

Cloud reset recovered from original + latest verified cumulative patch/ZIP;
145 hashes and independent byte comparison pass. Added
spectral-merge-companion.cjs and lib/semanticCompanionEnvelope.js.
Require unique native editor/metadata boundaries, flat unique metadata
keys and exact source text; the outer shell must be identical across
base/left/right except editor fragment, plainText and valid ISO savedAt.
Reject any divergent CSS/scripts/filename/URI/unknown metadata/shell,
no silent choice. Preserve carrier outer bytes exactly, replace editor
span and escaped authoritative plainText token only; inherit original
savedAt with explicit provenance and notSaved=true. Re-extract and verify
exact companion metadata, source projection, editor hash/inventory and
common shell. Return source and complete companion only as inert JSON,
no rendering or writes, no sanitizer claim, mergeReady=false.
7 added tests (141 total), actual dual-source kdtree full output matches
independently constructed expected complete document byte-for-byte,
lxml verifies exact metadata and projection, all 24 notes (one edited)
and 21 SVGs retained, inputs unchanged. Next: explicit conflict choice
workflow, reviewable inert report, guarded approved write later. SIP/1
guide maintained.

## 2026-12-28 04:30 scheduled pass — explicit hash-bound source conflict review

Added spectral-merge-review.cjs and lib/semanticMergeReview.js, read-only
human/JSON review. Group overlapping base-relative source edit pairs
into coherent connected conflict regions, deduplicate identical edits,
keep unrelated changes. Each exact base range has deterministic ID and
bounded base/left/right alternatives/digests, explicit null/base/left/right
choice. JSON template binds all six complete input hashes, including
outer HTML; reject stale inputs, duplicate decoded JSON keys, unknown
choice IDs and choices. Missing/null stays pending, no candidate until
all choices explicit. Candidate is exact source text SHA+bytes only,
not merged companion. Rich conflict/context decisions and note previews
remain separately unresolved, escaped human text, no active HTML or
writes. 9 added groups (150 total), real kdtree competing L4 choice
preserves independent right L100 edit and reports independent note.
Next: separate explicit stable-ID atomic rich choices and companion
reverification, then human approval/recovery output pair. SIP guide kept.

## 2026-12-28 05:00 — Rich annotation conflict choices

Added read-only spectral-merge-rich-review.cjs with hash-bound explicit
base/left/right choices for competing stable-ID atomic annotations at
unchanged anchors, with identical authoritative source. Both normalized
branches preserve every unrelated record, and existing exact donor replay,
common-shell and complete-companion verification prove final selected raw
subtrees. Seven new regression groups, including actual kdtree all 24 notes
and SVG inventory retained. Unknown, stale, incomplete, moved, ambiguous,
duplicate, removed or non-atomic choices refuse; no writes. Next: integrate
explicit source and rich decisions through reversible literal rebase, then
guarded new output pair and secure SIP runtime. Cloud GUI gaps remain.

## 2026-12-28 05:30 — Combined explicit conflict review

New spectral-merge-combined-review.cjs drives explicit source then rich
choices against the same six original inputs; normalized branch hashes
and nested manifests prevent silent reuse after changed source choice.
Three reversible literal source rebases preserve every rich payload and
shell; same-source rich proof then builds inert full companion and exact
source preview. Seven new regression groups including actual kdtree,
all nine combinations of one source and one rich choice, and independent
source/annotation edits. Independent lxml two-round actual CLI audit
verifies exact full companion, 24 notes, 21 SVGs and all inputs unchanged.
164 web tests. Next: guarded new output pair after exact preview approval
and a genuinely usable review interface. Then secure SIP protocol runtime.

## 2026-12-28 06:00 — Guarded reviewed-pair export

New spectral-merge-export.cjs, read-only until explicit approval of
original review ID, choices digest, exact source and companion digests,
canonical new directory and filenames. Recompute full combined review,
recheck inputs before/after, exclusively create new directory/files,
flush and reread exact bytes; verify native metadata/projection; receipt
last. Ordinary failure rolls back only new files; crash may leave
incomplete directory, no valid receipt. Existing paths/symlinks,
wrong filename, stale approvals and changes during export refuse.
Independent actual kdtree export audit confirms exact pair and originals
unchanged. Eight new regression groups, including injected disk fault
and concurrent original edit. Next: user-friendly review interface,
stable identity generation, SIP secure runtime/client guide.

## 2026-12-28 06:30 — Visual offline merge review

New spectral-merge-review-page.cjs emits standalone private HTML,
three-column conflict choices for source and rich records, original
context and exact inert output. Downloads hash-bound choice manifest;
source change invalidates rich selections, any change disables stale
approval. Optional export preview with explicit checkbox and approval
JSON; recompute via existing CLI, no writes or active input markup.
Authored CSS/JS hash CSP, encoded input JSON, text-only DOM. Six new
tests, VM DOM interactions and independent actual kdtree lxml report
audit. Real browser smoke attempted but Chromium wrapper binary
missing. Next stable annotation IDs in normal editing, further usability
and secure SIP command runtime; preserve original source and protocol.

## 2026-12-28 07:00 — Stable note identities in normal editing

Native HTML IDs assigned to new notes in active webview and standalone,
128 cryptographic random bits with collision checks. No load-time
retrofit. Copy/insert generated notes get fresh IDs; explicit custom IDs
unchanged, existing DOM nodes preserved during native paste. Note
creation collapses selection rather than deleting selected code.
Six new VM/semantic regression groups; actual browser parity test now
covers ID, copied note, source projection and reopen, pending native
browser availability. Next: medium/media IDs where safe, stable identity
review repair and SIP secure runtime. Demo review retained for daily
digest.

## 2026-12-28 07:30 — Stable native multimedia records

New SVG, raster image, recorded audio/video, downloadable attachments
and anonymous media in inserted fragments get stable root identities.
Retain authored or copied IDs; duplicate IDs are reported instead of
guessing reference remapping. No identity retrofit on open. Explicit
media annotation inserts no longer delete a selected source range.
Five new VM/semantic regression groups (189 tests). Optional real
browser checks added, still pending native capability.
Next: secure SIP/1 runtime foundation, parser/dispatcher and adversarial
tests against legacy server paths, then clients and Tk parity. Preserve
the original and do not enable external remote access.

## 2026-12-28 08:00 — SIP/1 constrained runtime foundation

Implemented strict byte JSON parser, shipped exact schema, authenticated
document-bound note-only session, revision and grant checks, bounded
idempotent ledger/rate/expiry, explicit loopback transport. No eval or
general command dispatch in new path. Actual TCP adversarial tests
include fragmented UTF-8, raw executable strings, invalid UTF-8 and
oversize frames. Tested inert note-only inserts with injected local
transactional adapter, unchanged exact source, stale/duplicate refusal,
unverified operation revokes. 11 new test groups (200 web tests); independent 5,056-shape audit agrees with Python JSON Schema.
Live editor/Tcl integration and actual client not yet implemented;
legacy prototype channel unchanged and not a SIP fallback. Next:
wire a real VS Code native note adapter and explicit locally authorized
session lifecycle with no evaluator path; verify source, revision,
undo and save/reopen. Then actual CLI and Tk parity.

## 2026-12-28 08:30 — Experimental native VS Code SIP note adapter

Actual provider local opt-in modal/clipboard credential, assigned loopback
port, explicit stop, panel close/rebind, external source change and expiry
lifecycle. Fixed correlated snapshot/note bridge; source/version + live
DOM epoch/HTML revision. Native note edge insertion preflight/all IDs,
literal encoded note text, independent exact expected markup proof, one
undo entry and no source edit/implicit save. Old ordinary changed/save
snapshots cannot overwrite SIP notes; correlated late successful receipts
recover separately, no canonical/source writes. 7 new groups (207 web
tests) including actual provider entrypoints + real TCP + extracted
webview VM and explicit rich save with exact CRLF/Unicode source. Native
VS Code/browser GUI remains unverified; optional browser cases added.
Legacy evaluator still present but cannot run concurrently in this
extension host. Current subset note-only at true start/end, no remote
Save or source index yet. Next actual Node command client and accurate
AI guide, then exact source index, media and Save/Tk parity.

## 2026-12-28 09:00 — Secure actual Node SIP command client and AI guide

Dedicated sip_client.cjs real command/file/stdin client, explicit
cmd_client.js --json alias with no legacy fallback. Strict bounded JSON
and canonical session token injected from environment, fixed IPv4
loopback port, one request and absolute deadline, strict response
schema/correlation/semantic receipt checks, token-safe diagnostics,
exit 0/2/3/4, no blind retry. Seven new test groups (214 web tests)
with real CLI subprocesses and actual loopback, malformed/oversized
input no connect, token leak/wrong ID/legacy/invalid/extra/slow reply
refusal, stale and exact replay. Actual provider + extracted webview
VM test now uses real CLI for hello and source-neutral note.
Updated self-contained AI guide with tested CLI and exact current
note-edge subset vs full design, 13 complete guide frames schema valid.
Tcl client and GUI verification remain pending. Next: exact source
compact index/Unicode-scalar boundary and affinity, then Save and
additional typed payload/runtime parity.

## 2026-12-28 09:30 — Exact source positions and rich-anchor proof

Implemented bounded pure Unicode-scalar/UTF8/UTF16 coordinate resolver
for familiar source index, source line/column and byte. Two proof
paths: actual raw editor projection matches source EOL-only (even
represented hidden whitespace), or both normalized origin gaps unique.
Certified literal/entity/astral or safe structural child boundaries,
explicit before/after contiguous atomic rich siblings, refuse opaque/
noneditable/multiple/hidden ambiguity. Exact raw typed note batch
preview, stable IDs, no source/projection/carrier changes, no DOM
execution. 10 new groups (224 web tests), >4096 JS boundary roundtrips,
4742 independent Python coordinates and actual lxml kdtree audit:
5 source anchors, all 24 original notes and 21 SVGs retained, raw
projection identical. Actual live source-index transaction not wired
or advertised yet; native guide note-edge capability unchanged.
Next: bridge trusted descriptors to real filtered DOM paths/text
clusters, exact receipt proof, descending batch + one undo and
actual host/CLI test. Then separately granted current-name Save.

## 2026-12-28 10:00 — Live indexed native-note transaction

The experimental VS Code SIP listener now advertises index in
source space, source line/scalar, and existing editor edges. Host
plans trusted serialized anchors from one exact fresh snapshot;
webview maps filtered live DOM paths, adjacent text clusters and
safe structural child boundaries; preflight all IDs/targets, group
equal raw offsets in request order and insert descending via actual
Range/child operations. Exact expected serialization and raw source
projection proved on host, unchanged live projection checked on
webview, one undo entry, no source writes or automatic Save. Source
byte, editor index, inspect and other payloads remain unsupported.
Three new groups (227 web tests), independent DOM model, real
loopback CLI, mixed edges, Unicode/entities/affinity/transients,
bad target, unmappable path and projection rollback. Native browser
parity case added, native GUI pending. Updated AI client guide.
Next: separately authorized current-name remote Save and Tk parity.

## 2026-12-28 10:30 — Separately granted current-name Save (clean-source subset)

Added explicit Note + Save local command/modal, document.save grant,
revision-bound protocol dispatch and exact receipt/idempotence checks.
The current native-note workflow saves the named file's normal rich
companion only after confirming existing source exact UTF-8 disk bytes
(optional BOM); no source write, Save As or remote chooser. Refuse dirty
source, dirty open companion and unreviewed stale reconciliation preview.
Shared explicit rich save builder/state, companion fingerprint tracking,
regular single-link guarded reads, complete exclusive temp, recheck
before publication, exclusive creation/atomic replacement and exact
readback; no-op retains original timestamp. Separate recovery on
mismatch, truthful partial/uncertain receipt and no blind retry.
No portable filesystem CAS against hostile/noncooperative external
writers; native Windows metadata/GUI and dirty source Save remain
pending. Six new tests (233 web tests) including real provider/CLI
and independent filesystem guard, exact BOM+CRLF, stale/alias/race/
cancellation/partial/no-op/replay. Updated self-contained AI guide.
Next: ordinary dirty-source save when safely verified; typed rich
payloads and Tcl/Tk migration.

## 2026-12-28 11:00 — Static SVG safety and exact placement oracle

Recovered verified 10:30 checkpoint from Library after cloud reset.
Dirty-source remote Save remains restricted: native save participants,
encoding and conflict/permission-dialogue behavior cannot be certified
by host mocks, and clean-only session consent must not silently widen.
Moved to source-neutral static SVG diagrams. Implemented strict bounded
typed parser (no DOM/raw execution, static geometry/text and literal
presentation only, no external references, scripts, classes/styles,
animation, untrusted IDs or namespaces), finite numeric/path/transform
validation, typed canonical inert markup and separate stable root ID/
accessible label. Pure mixed SVG/note exact source-placement oracle
checks all assigned IDs, raw projection, preserved carrier and same-
point batch order, including actual kdtree. Five new JS groups (238
web tests expected), independent lxml 256 diagrams + 35 hostile cases,
three kdtree exact placements retaining 24 notes and 21 SVGs.
Offline only; actual listener still native note and clean-source Save.
Next: fixed createElementNS live static SVG/native note transaction,
real TCP/CLI, guarded Save/reopen parity, update AI guide on actual
capability; then remaining typed payloads and Tcl/Tk.

## 2026-12-28 11:30 — Actual static SVG/native note insertion

Separate local Diagram Session and Diagram + Save Session advertise
restricted static SVG alongside native notes; default note-only
sessions unchanged. Host assigns missing stable IDs and uses offline
mixed preview for exact raw source proof, sends typed trees only.
Shared DOM-free validator additionally validates prepared tree in
webview before fixed createElementNS/attribute/TextNode construction,
detached exact outerHTML proof, all IDs/anchors preflight, one undo,
mixed same-position stable order, exact source and markup receipt on
host and webview, late mixed recovery only. Real TCP/Node CLI actual
host/VM webview, rejected unsafe SVG, typed-tree tamper refusal,
actual provider clean-source Save and exact normal reopen, original
source unchanged, late mixed SVG/note recovery. Two new groups
(240 web tests); native GUI namespace/one-undo parity case added,
not run. Updated standalone AI guide and protocol status.
Next: source-neutral styled explanatory text, other typed rich
content, Tcl/Tk migration and semantic diff/merge workflow.

## 2026-12-28 12:00 — Source-safe clipboard across web editors

Before introducing more visible explanation types, audited existing
projection and found another source integrity gap: ordinary rich copy
and line yank/delete advertised **diagram labels, note button text and
media fallback text** in text/plain, even though Save omits those.
Fix both active VS Code webview and standalone browser editor, with
identical source-only projection helper. Rich text/html still follows
its existing path. Partial ranges inside atomic annotations adjust
only a cloned plain-copy range; no leaked orphaned label text and no
live selection changes. Retain the visible DOM source whitespace
instead of trimming the plain selection. No new carrier format, no
protocol/grant change, no changes to legacy standalone text helper.
Six new web tests (246 total), independent lxml audit of 257 exact
DOM projections including real kdtree 24 notes/21 SVGs; native browser
copy regressions added for both clients, executable unavailable.
Next: typed styled explanation representation with compatibility
proof. SVG text boxes can remain explicit SVG payloads; a native
styled paragraph cannot simply be a noneditable span. See
SOURCE_CLIPBOARD.md for criteria and the typed foreignObject option
to investigate without widening the untrusted SVG allowlist.

## 2026-12-28 12:30 — Independent Tcl SIP/1 parser and validator

Headless Tcl 8.6 data-only protocol foundation (no listener started,
no editor mutation, no grant). Native Tcl's permissive UTF-8 conversion
is preceded by a bounded strict byte validator, rejecting overlong,
surrogate, out-of-range, truncated, stray continuation, NUL and BOM.
Explicit tagged JSON tree distinguishes string/list/object/boolean/
integer/null, decoded duplicate keys, scalar surrogate pairs,
canonical safe integers, 1 MiB/depth32/nodes50000 limits. Tcl 8.6
supplementary character unit handling tested; no eval/subst of data.
Closed schema matcher against adjacent copy byte-identical to
shared+VS Code schema, canonical typed response/replay JSON.
New core test suite: 5660 exact Node/Tcl outcomes and canonical frames
(484 accepted, 5176 rejected), independent Python Draft 2020-12
shape audit 5056 agrees across all three and Python UTF-8 literal
audit 103662 exact comparisons, 12973 accepted/90689 refused.
All 44 published frames accepted. Legacy evaluator unchanged,
explicitly unsafe and separate; secure Tcl network listener, token,
session/authorization and actual widget adapter/client still pending.
Next: separate loopback transport and session proof with fixed
typed dispatch, local CSPRNG and document binding, then actual
Tk notes and current-name Save only after native verification.

## 2026-12-28 13:00 — Native Tcl structured client interoperates with VS Code

Dedicated JMWrap/sip_client.tcl, no legacy fallback. Strict typed local
JSON, canonical protected token, bounded binary local input (normalize
absolute path before Tcl open; Unix nonblocking), explicit supported
hello/native note/static SVG source-index or editor edge/current-name
Save subset. Fixed loopback IPv4 NUL framing, async socket and absolute
deadline, one bounded receipt, uncertain after write, no retry, strict
shape/correlation/secret and semantic count/IDs/source-neutral/Save
checks, exit 0/2/3/4. Actual Tcl client real TCP against existing Node
session, 48 child process checks including hostile replies; separately
re-ran three actual production host/VM webview/provider tests with
Tcl CLI, mixed source anchors/SVG/notes and clean-source Save/reopen.
Default web tests continue using Node. New core group, Tcl listener
still not available. Updated AI guide. Next: secure Tcl session and
loopback listener against fixed mock adapter, local CSPRNG and exact
auth/replay/revision proof, then actual Tk native adapter.

## 2026-12-28 13:30 — Authenticated Tcl SIP session and bounded TCP

Independent note-only Session core via trusted fixed local callbacks;
fixed Node crypto-only entropy helper, full credential XOR compare,
schema/error validation, no secrets in other fields, fresh exact bound
document/name/source hash and revision, grant/target/identity/refusal
proof, no-op/replay cache bounded by count and byte reservation, rate/
idle/lifetime/backwards clock, reentrant busy, revoke on uncertain.
No Save/source/SVG/HTML/other grant. Independent explicit Tcl IPv4
loopback class, one request per connection, NUL binary frame limits,
aggregate active reservation, clients cap, deadline, stop/revoke and
lease-safe channel cleanup; no fallback. 364 session assertions;
19 actual TCP checks from Node and Tcl CLI, cross-language replay,
hostile framing, limits/timeout/shutdown. Mock adapter only, no actual
Tk widget/UI. Both new groups integrated. Next: native Tk exact
source projection and note sidecar staging/rollback adapter proof;
then opt-in local editor session and separately confirmed Save.

## 2026-12-28 14:00 — Tk exact clean-source anchors and staged sidecars

Recovered prior checkpoint after cloud reset: all hashes and 145
baseline entries verified, independent patched work and extracted ZIP
byte-identical. New local Tk anchor planner exact disk SHA via fixed
local binary helper; BOM/CRLF/CR logical only, exact raw bytes retained,
no synthetic newline or numeric coercion, strict clean widget get and
contiguous text/window/image dump with exact text/atom proof.
Index/source scalar mappings, true editor edges and rich affinity;
native index queries derived locally, unique verified prefix/suffix,
no remote expressions, batch recheck disk+dump. Headless UTF16 and
scalar widget models 240 assertions; independent Python/Tcl 11662
coordinate cases. Staged note sidecars trusted local nonce paths,
exclusive creation, exact literal UTF8 readback, all preflight before
writes, source+directory identity checks and commit proof, rollback
only unchanged owned files, preserve uncertain sidecars; 21 assertions.
Actual Tk parity fixture attempts native text, media/window, source
anchors and staged note with fixed callback, but stopped at package
require Tk: missing DISPLAY/Xvfb. Added optional --tk test;
no live Tk UI/Save grant. Next native note transaction orchestrator
and widget adapter candidate with actual parity prerequisite. Existing
legacy saveToTextFile includes sentinel; do not route remote Save.

## 2026-12-28 14:30 — Candidate recoverable Tk note transaction

A full candidate transaction builds expected ordered native media
positions from a single clean source snapshot and expected local
protected-rich evidence (including generation). Preflight all targets,
IDs and literals; use local nonce/ordinal staged sidecar paths.
Place descending native positions, reversing equal ordinal; verify
after every placement exact source bytes/text, old+new ordered media,
protected evidence and owned windows before commit. Safe rollback
requires proof before/after each owned removal; uncertain effects
preserve referenced files/draft, modified files never deleted.
Fixed direct Button/embedded Window hooks avoid legacy -create Tcl
interpolation, use list-form trusted display callback and existing
local filename mapping. Stage explicitly retains uncertain files.
Headless independent unit/scalar tests include stale generation, exact
BOM/CRLF, literal payloads, same-position order, target/ID preflight,
clean rollback and fault injection. Expanded actual Tk fixture tests
native candidate insertion and rollback, but GUI remains unavailable.
No live Tk server/UI/Save grant, no full production rich evidence,
HLT persistence/undo proof or native pass claimed. Continue broader
format/diff-merge and review UX after this bounded native foundation.

## 2026-12-28 15:00 — Branch-specific annotation context evidence

Combined Spectral HTML review now distinguishes each branch's
original annotation payload from source context after source choices
and reversible rebase. Exact raw source region plus previous/next
line including whitespace/EOLs and relative source-boundary ranges,
and normalized context separately; changed, mapping uncertain, shift
only, local unchanged, source unchanged. Full payload or own-tag
identity proven by original ordinal of the reversible rebase, not
heuristic matching across branches. Bounded raw context (8192 units),
explicit uncertain evidence, bounded prioritized display (180 per
branch), complete counts and digest bound to original/chosen source
and editor hashes. CLI summary and inert offline page show branch
evidence and hide stale evidence after source choice changes. No
claim of correctness, authoring provenance or final selected
annotation source; no format/source/annotation changes. Next link
the context diagnostics to actual selected rich payload provenance
and make explicit review actions navigable without misleading UI.

## 2026-12-28 15:30 — Verified output annotation construction trace

Bounded native HTML merge assembler records exact retained carrier,
donor replacement/insertion output ordinals; rich choice normalization
redirects explicitly selected payload to actual original branch
ordinal. Verify every final annotation payload and ordinal, route
uniqueness and branch context identity (complete records retained
internally despite bounded prior display). Mechanical trace, no
authorship claim. Exact compatible payload+anchor equivalents counted
per branch, including anonymous duplicates; alternative changed or
uncertain context visible even when carrier source unchanged.
Final placement mismatch and uncertain origin evidence flagged;
digest binds review, choices, source, companion, branch contexts
and all output records. Inert output review panel, flagged/media/all
filter and exact source/rich choice invalidation. Export receipt adds
evidence digest, approval format and actual source/companion unchanged.
Tests cover explicit options, donor/retained/insert/delete,
duplicates, forged routes, alternative risks, row budget, real
kdtree and hostile VM. Continue broader full toolkit improvements.

## 2026-12-28 16:00 — Actual VS Code visual merge command

User prioritized native webview; used pass for four related tested
improvements: (1) actual registered command six explicit file
pickers with exact bounded local UTF-8 snapshots, trusted workspace,
dirty/stale invalidation, fixed session/revision/manifest choices
and host recomputation; (2) side-by-side source-only verified raw
edit ranges and independent rich cards, safe static SVG-backed
thumbnails from strict typed validator in host and UI (11 of 21
real kdtree diagrams, unsupported placeholders; no original
active markup executed); (3) verified merged source and rich-layer
overview with exact output/provenance, stale result hidden; (4)
guarded new-folder export with native parent selector, read-only
proposal, checkbox and separate native modal, exact recomputation,
new-only pair+receipt; cancelled/stale/occupied destinations never
overwrite originals. UI and host actual command handlers verified
through real disposable files and VM, independent Python/lxml
host panel audit, optional native VS Code fixture added but
desktop executable unavailable here. Documented user workflow.
Next dedicated paired two-way diff command/side-by-side navigation,
safe media subset and native Windows certification, then broader
toolkit and protocol. PRIP unchanged.

## 2026-12-28 16:30 — Native two-way diff, safe PNG, source navigation

Actual command Spectral Web: Open Visual Diff Review, four explicit
saved local source/HTML inputs, shared bounded immutable snapshot
and stale detection, no ancestor/merge/export/write. Conventional
companion suggested but never implicitly selected. Side-by-side
source exact raw hunk replay with raw surrounding line context,
rich changes filtered by type/search, unpaired ambiguity groups,
matched raw source context and weak identity uncertainty, outer
shell differences explicit. Fixed confirmed semantic identity bug:
different nonempty explicit IDs cannot match by fallback anchors,
remain additions/removals. Shared source navigation to explicitly
selected files and exact host-resolved displayed hunk/annotation
ordinals, BOM/UTF16 roundtrip and late drift checks, never arbitrary
path/range or edit. Both merge and diff panels now show bounded
re-encoded embedded RGB/RGBA PNG: strict original img digest/
attributes, base64/CRC/chunk/dimension/bounded inflate/filter proof,
strip metadata, canonical three chunks, UI revalidates bytes and
uses fresh img with data-only CSP. Kdtree 1056×648 PNG exact
filtered scanlines; safe SVG thumbnails remain; unsupported
media placeholder. Host/VM tests and independent Python/lxml
actual two-way host and PNG scanline oracles; optional real
native diff fixture including real PNG decode added, no current
GUI certification. Next: improve source/companion pair presets
and visual navigation (synchronized source and annotation
inspection), broader safe multimedia, independent host tests,
then secure styled text command protocol. PRIP remains paused.

Additional source-integrity regression during visual diff work:
two branches changing different UTF-16 halves of the same astral
scalar previously could be classified as disjoint edits and synthesize
a different valid character. Shared Myers implementation now
uses Unicode scalar tokens only when supplementary text is present,
converts back to exact UTF-16 ranges and independently replays source.
Whole-character replacements conflict, both explicit choices valid;
supplementary insert/delete and hunk hashes tested. No silent
invented source. Distinct explicit rich IDs likewise no longer
inferred as modifications by fallback anchor matching.

## 29 December — live source-save reconciliation and deliberate authority
- Locally authorised verified open-view preview refresh with a generation/DOM epoch compare-and-swap; deferred until visible for hidden tabs. Does not mutate saved source or canonical HTML.
- Independent live rich edits preserved and offered merge, keep, or isolated rich-version diff; separately confirmed version-bound native unsaved buffer adoption requires Auto Save off. Original source and companion recoverable; explicit rich save remains the commit point.
- Host harness verifies the actual kdtree walkthrough retains 24 notes and 21 SVGs after an unambiguous source insertion, and exercises conflict choices, stale generations, hidden panes, and concurrent edits. Optional physical browser and VS Code host tests added.

## 29 December — review combined independent plain and rich code changes
- Exact three-source review planner, conservative opposite-direction diff alignment screen, conflict decisions bound to three source hashes and live rich bytes. Exact inverse projection permits projected anchor reconciliation only when raw candidate reconstruction independently matches.
- New Review combined version choice creates exclusive isolated input copies and receipt, exposes disjoint exact source preview or explicit ancestor/plain/rich choices. Inert annotation/opaque raw inventory must survive; source diff and existing native visual rich comparison are available. No live source/HTML mutation/adoption from combined preview, no SIP changes.
- Actual K-d tree rich edit plus saved plain insertion retains 24 notes, 21 SVGs and all 322 annotation/opaque atoms. Manual native checks documented; host and pure models exercised overlaps/cancel/stale source, rich, saved/unsaved review files, and BOM.

## 29 December — guard deferred rich editor insertions
- Reproduced actual media picker FileReader callback that inserted after an editor-generation replacement at the new caret. One-shot local generation/DOM-epoch and immutable Range leases now hold automatic refresh through in-flight file/attachment/media/clipboard/indexed read and PlantUML actions; stale/cancelled/expired callbacks cannot mutate a new target.
- Permission/recording callbacks are guarded from initiation through conversion; stale completed recording remains in memory for explicit reinsertion and independently checked new sibling media recovery (fixed supported containers, bounded 32 MiB), no source/HTML overwrite or SIP privilege change. Legacy linewise flattening refuses enriched editors.
- Actual callback harness exercises delayed reads, original caret, busy CAS, stale generation/epoch, cancellation, expiry, errors, old picker events, source imports, indexed reads, recording permissions/recovery, PlantUML and clipboard. Optional actual DOM test and manual Windows checks added.

## 29 December — deliberate combined adoption with read-only browser preflight
- Fixed-purpose bridge richRefreshProbe shares detached candidate verification and generation/epoch/busy gates with existing live refresh; no browser swap, undo reset, or SIP capability on probe. Host independently verifies source projection and exact raw annotation/opaque inventory of prepared serialization.
- Explicit Use combined version in unsaved editors after isolated review (Auto Save off; visible rich tab; native-compatible EOL; trusted local exact original, isolated copies, dirty aliases, actual source version). Probe first, version-bound undoable native TextEditor.edit, final browser CAS, exact receipt/raw bytes/version checks. Only complete confirmation enables normal local rich Save; no implicit disk save. Partial/uncertain results preserve both isolated versions/latest observed rich draft and remain conflicted with native Undo available.
- Actual provider harness on disjoint/overlap/BOM/CRLF/Unicode, mixed EOL refusal, stale choice, probe busy/invalid, rejected native edit, post-native/DOM failure, final uncertain generation; actual K-d tree retains 24 notes and 21 SVGs before explicit Save. Optional actual DOM browser probe and native Windows smoke guidance.

## Native interior line provenance pass (29 Dec, 13:40 UK)

Restored the immutable original and verified native append release from
Library after cloud reset: all 145 original hashes, exact binary patch
application and ZIP extraction equality. The previous build preserved all 483
relevant k-d tree identities during a verified append (675 web tests, 40 core
groups across isolated rerun).

Integrated bounded exact native content-change origin runs. For complete-line
edits in an exact flat or single explicit source-container layout, unchanged
original line identity can now survive interior insert/delete even among
duplicate lines. An independent candidate inventory and detached browser probe
must preserve raw atom payload, parent, transported raw/projection anchor and
any previously verified declared local neighborhood. Native range replay,
exact file version/bytes and CAS still guard the preview; neither source nor
companion is written by refresh. Deleted/changed/ambiguous anchors trigger
review. Whole-document replacements, unexplained legacy section padding and
unreplayable events retain the existing conservative path. The older exact
append route remains separate.

Focused tests: 10 native line-origin unit cases, 3 new provider cases and
3 prior actual k-d tree append provider cases passed. Independent origin-run
audit 6144 native events, 204827 interval and 10213 gap queries passed. Added
native VS Code interior duplicate-line insertion smoke; native GUI prerequisites
still unavailable in cloud. Full exact release report recorded separately.
Next: extend verified raw-to-local line origins to the actual multi-section
walkthrough with layout-only padding; do not guess blank or moved anchors.

## Surgical native section insertion (29 Dec 13:54, focused checkpoint)

A second focused change integrates the tested multi-section splice prototype.
For a single actual native whole-line interior insertion, the precise
authoritative source cut must map uniquely into the existing renderer
projection and editable DOM child boundary. Both before/after-rich affinities
must agree. Inserting escaped literal source at this cut preserves every
original serialized HTML byte. All atom payloads, parents and transported
raw/projection anchor intervals (including complete unchanged hidden ranges)
must independently verify, as must previously matching declared local context.
The same proof runs on the detached browser-prepared markup before live CAS.
Unsupported deletion/multi-edit/layout cuts remain review-only. The native
flat interior proof is deliberately restricted to interior edits to avoid
superseding the established prepend and append workflows.

Actual repeated-line k-d tree insertion before return; now preserves all
483 relevant identities (24 notes, 21 SVGs) and all original HTML bytes.
Prior independent prototype verified 11 duplicate line insertions, eight
previously unresolved, and DOM-normalized markup; changed identity/missing
event proof and unsupported deletion refused. Focused unit/provider checks
passed, native GUI parity case added. Full exact release core verification
remains pending at the checkpoint; do not claim graphical verification.

## Atomic multiple native source section insertions (29 Dec 14:05 UK)

The preceding surgical single-insertion release passed all 693 web tests and
all 40 supported cloud suites, with 11 separate optional GUI prerequisites
blocked. This focused extension accepts up to 16 pure complete-line interior
insert runs exclusively derived from independently replayed native origin
events. Every original raw source interval must survive; no deletion or
replacement or equal-byte re-created origin qualifies. Each HTML cut must
resolve uniquely at the same original source/renderer boundary and stable
editable child boundary for both affinities, with monotonic, nonoverlapping
original offsets. Only after all cuts resolve does one assembled candidate
insert escaped literal source while retaining every original HTML byte.
Independently transport every original annotation, opaque and structural
identity and declared local context. The actual detached browser candidate
must verify, then a single guarded compare-and-swap updates the preview.
One ambiguous cut or altered identity must never partially refresh.
A clean ordinary candidate in this supported native insertion scope may only
substitute if the same native atom transport proof verifies; a changed
previously verified local declaration remains review-only.

Independent actual multi-section k-d tree audit used 2, 3, 4 and 11 disjoint
duplicate-line insertions across sections: exactly all prior serialized bytes,
483 relevant anchored identities, 24 notes and 21 SVGs preserved each time.
Provider checks cover sequential shifted native offsets, a mixed ambiguous
blank row/correct insertion, and tampered second cut preparation before atomic
swap, with safe manual retry. Deletion remains conservative. Native browser
parity test added; full exact release verification is recorded in the dated
report. Next product work should return to review/merge usability and
source-neutral explanation security/parity after this safety milestone.

## Inert canonical PCM audio waveform and bounded playback review (29 Dec 14:11 UK)

Return to the multimedia diff/merge product goal after the source-origin
safety milestones. Native two-way visual diff, complete paged rich changes,
and three-way merge branch/conflict/selected output cards now display a
verified bounded peak-amplitude envelope and PCM format/duration/hash for
canonical typed embedded WAV audio. Short safe clips can play on explicit user
interaction using fixed data-only native audio controls, preload=none and no
autoplay or external URL. Larger validated clips remain waveform/metadata
only; budget caps validation and playback bytes per overview/page. Host
verifies exact original subtree digest and strict typed PCM profile, strips
only recognized inert capture suffix; browser independently checks closed
descriptor and recomputes peaks for player-bound data. Never load original
active markup or an unsupported legacy media URL; source and companion
unchanged. Added pure waveform, hostile media/tampered descriptor/budget
tests, actual diff/merge host/VM playback and paged preview tests, optional
actual browser fixture. Native GUI remains unavailable in cloud.

The same audio review checkpoint supports the known native Java Sound passive
voice recording profile: RIFF WAVE fmt=18 tag 7, mono 16 kHz μ-law, zero codec
extension and immediately following exact data payload; no unknown chunks.
The actual Java helper format was independently reproduced with synthetic
diagnostic PCM using Java AudioSystem (including an odd-sized unpadded WAV
data chunk). Host arithmetic μ-law decoding produced a canonical PCM WAV
byte-for-byte identical to independent Java decoding, with verified original
and decoded hashes. Strict passive native audio attributes only; no original
codec or markup sent to browser, and no unknown or external URL. Added
focused actual Java fixture and native diff preview tests. Other legacy
compressed recordings such as arbitrary WebM remain inventory-only.


## Reviewed local literal source adoption (29 Dec 14:40 UK)

The first deliberate local human-authorized source insertion path is now
connected to the native VS Code command palette and Workbench. A bounded
strict local JSON proposal can be adopted only against the exact active
clean named rich and native source, trusted workspace, Auto Save off, no
command listener. All literal additions and evidence appear in the native
modal; no request through SIP grants source insertion. Distinct local files
are pinned by physical identity and exact bytes; input changes or drafts
refuse. The independent raw editor and ordered rich identity/anchor transport
proof verifies candidate and detached actual browser serialization, including
before/after-rich affinity and same-boundary original note ordering. A
verified private recovery directory is created before a single coalesced
undoable native insertion, then rich CAS and exact native/DOM readback; no
implicit Save of either original. Lost/late/partial receipt preserves the
uncertain conflict; no automatic retry or undo. Focused actual registered
command host model covers clean, refused, stale, dirty and uncertainty cases;
physical native test and actual browser parity added, execution separately
subject to graphical prerequisites. The wrapper grants a bounded 360s
ceiling only to the existing slow real-loopback Tcl candidate adapter (exact
isolated 283-assertion rerun passed after the previous 120s timeout).


## Explicit source-scope and legacy compatibility (29 Dec 15:01 UK)

The existing narrow local reviewed insertion path stays the default. A
specific exact-scope or exact-raw-projection refusal may now offer the human
a separate explicit native local mode selection: existing single-line
recognized source-line or source-only non-atomic own-tag formatting can
expand on its original line; unique legacy source mapping can separately
prove both the exact authoritative source splice and exact old raw renderer
splice, without normalizing original bytes. Complete typed input/coordinate/
native-EOL preflight rejects malformed or too large proposals before mode
selection. Full actual detached prepared HTML must equal exact candidate
serialization in these modes; raw original markup extents, payloads, order,
parent and raw/projected source ranges plus matching local context all
transport. Unknown named/link/interactive/media scopes, new lines in named
source/formatting, ambiguous hidden boundaries and browser repairs refuse.
Existing source authorization and private recovery plus one undoable native
edit/rich CAS unchanged. No remote source grant. Actual shipped kdtree legacy
two insertions 4.3/5.3 extend only L4/L5 and retain all 483 original identities
including 24 notes and 21 SVGs. Independent Python lxml check verified all
24 note and 21 SVG subtrees, original ordered IDs/attributes, other named
lines and independent exact Unicode/CRLF source bytes. Optional actual native
VS Code and browser scope tests authored; cloud graphical prerequisites
unavailable. Reproduce independent audit with
`python development_tools/SpectralHtmlEditor/Spectralweb_vscode/test/local-scope-independent-audit.py`
from release root (requires Python lxml and Node).


## Authenticated source-proposal-only SIP staging and local handoff (29 Dec 15:20 UK)

Wire additive source.propose, distinct grant/closed literal source-space
items, unchanged revision and explicitly not applied/saved pending receipt.
Dedicated local user start and review incoming/stop commands, Workbench,
existing loopback transport, immutable single pending data, replay/ID/TTL/
secret/rate/refusal checks; no remote source or rich mutation, read, path,
Save or eval. Read-only actual native/rich proposal preflight and physical
source/companion identity exact, candidate/mode/EOL/items digest; private
local binding and editor hash are not wire disclosures. One-shot local take
revokes token/stops listener before existing full local modal/strict
mode choice and revalidated candidate through native undoable edit/rich CAS.
Cancel/stale/partial preserve original files and recoverable uncertainty.
Actual registered provider mock host, actual Node client over real loopback,
read-only exact/scope/actual kdtree legacy adapter tests; existing rich-only
server and Tcl note server reject source.propose, Tcl client explicitly
refuses locally; shared JS/Tcl schema mirrored and examples validated.
Current source proposal is not a direct remote source insertion or dirty
source Save capability. Native GUI evaluation pending.

Full release test caught an outdated embedded example fixture: canonical and
mirrored protocol schemas and all 48 published request/response examples
validated, but the self-contained web test fixture still held 44 prior
examples. Mirrored exact published example bytes, made parity check count and
validate every direction, and explicitly require the new source-proposal
pending receipt. Targeted exact schema/fixture parity passed before full
recheck. No product command behavior was changed by this fixture correction.


## Cross-client source proposal and compact safe AI client kit (29 Dec 15:53 UK)

The Tcl structured CLI now submits source.propose to the actually granted
VS Code proposal-only session and independently verifies unchanged revision,
canonical items digest, EOL byte delta, exact count, pending status and no
mutation or Save. Shared bounded local digest utility uses the pre-existing
fixed shipped Node binary stdin helper, lazily only for source proposal in
Tcl client; existing notes/diagram/Save dependencies unchanged, Tk anchor
compatibility wrapper preserves exact binary hash. Actual TCP Tcl client,
Node replay/local take; eight forged inconsistent receipt types refuse and
missing helper before-send with zero socket requests. Actual Tk note-only
backend still refuses the new op; no unused grant widened. Authored physical
native source proposal test with actual real native document, rich webview
and TCP, fixture-only human grant/modal answers, exact unsaved adoption and
Undo. Native prerequisites separate. Added reproducible explicit client kit
builder and audit in protocol folder: typed clients, approved bounded local
media/source preparation, docs and exact file manifest, no user project data,
credentials or executable legacy client. User can hand the compact kit to an
AI independently of the full source ZIP.


## Audio comparison and playback coordination (29 Dec)

Paired visual diff and competing merge annotation records now display
independently verified original/decoded digest equality and explicitly
bounded same-timeline sample deltas or advisory peak-bin differences.
Different timelines get no direct numerical sample/envelope comparison.
Per-document playback coordinator pauses other, hidden, collapsed or
detached playback controls without ever calling play. Late paged changes
use the same proof and budget; original source and companion untouched.
Focused pure, actual provider/VM and callback tests cover descriptor
verification, decoded equality, sample difference, no-autoplay and
pause/remove/collapse behavior. Optional physical browser event test
authored; native GUI remains a separate check.


## Native Tk separately granted current-name note companion Save (29 Dec)

Default-disabled note-only SIP still denies Save. Separate local menu and
new human consent/token add document.save only for already-current exact
named source and proved ordinary note-only HLT. Actual serializer plan
validates source and ordered native note coordinates, retained reference
physical identity/bytes or literal embedded payload, refuses other media
or unverified external metadata. Whole rich/source lease before serializer,
before bounded companion-only replacement, after exact readback; intended
companion fingerprint alone rebinds semantic revision. No source write,
no evaluator or arbitrary path/Save As. No-pump local clean hook, pending
bookkeeping gate, cleared old batch undo, exact no-op/replay. Uncertain
postwrite receipt marks the same generation dirty and revokes, retaining
source, HLT, draft and sidecars. Actual controller loopback and local
serializer headless tests, optional real Tk native grant smoke added;
physical Windows/native display remains separate.


## Proved passive mixed-media Tk Save and external client interoperability (29 Dec)

Current-name Save's separately consented native Tk grant now retains
proved existing N/F/M/I passive rich atoms (exact references or EN/EF/EM/EI
payloads; I reference requires actual native PNG bytes equal selected file,
EI exact native PNG and default geometry). Fixed native callbacks are
checked but never invoked; exact original extension, anchors, source
CRLF bytes and entire rich lease verified precommit and after readback.
Unproved metadata, media and legacy alternate .mp3 fallback refuse safely.
No new remote insertion payloads, no source write, no Save As/eval/path.
Actual separate real Node/Tcl CLI subprocess test covers default denied
Save, granted literal note, named Save, cross-language replay/no-op,
external HLT refusal and no credential leak. Actual mixed-media headless
serializer/restore verifies reference and embedded modes, late alternate
file refusal and original data preservation. Added native Tk actual
Text/Button/Photo smoke fixture; physical native display remains pending.


## Strict Unicode HLT restore and visible-style Save (29 Dec)

Independent scalar-native fixture exposed actual legacy strict HLT
restore shifting styled ranges after supplementary source even with
exact source bytes. Named-file strict restore now advances actual
observed literal text and uniquely verified native boundaries (tries
scalar and Tcl units), verifies each actual single zero-source rich
atom, applies exact stored style spans after materializing atoms; strict
preflight refuses split scalar tokens. Non-strict/clipboard/overview
and transform cursor behavior unchanged. Separate current-name Save
additionally independently verifies serializer BG/DF, exact visible
tag style definitions/ranges clipped only at sentinel, fixed local
hyperlinks and nonconflicting priority-independent overlap. Unsupported
style/priority/bindings refuse. Actual BMP/scalar/UTF16 model
serializer, strict restore and Save assertions plus existing HLT,
clipboard and passive mixed checks passed; native physical optional
fixture authored, display not available.


## Conventional paired Visual Diff/Merge entrypoints (29 Dec)

New Workbench/palette paths cut normal review input picks from four or
six to two or three explicit source files plus one native pair
confirmation, using exact conventional source+.html siblings. Bounded
local immutable snapshots and projection/metadata checks, physical
cross-role aliases and symlinks/dirty/trust refusal; labels legacy
metadata-free projection honestly. Literal quoted names and digest
prefixes in modal, exact physical/byte/staleness recheck, same confirmed
host snapshots open existing visual review. No writes or inferred merge;
explicit manual commands unchanged and remain for nonstandard/stale
companions. Actual registered-command tests and native desktop fixture
authored, native host pending.

## Inert embedded attachment and video payload evidence (29 Dec)

Visual review now identifies canonical bounded direct embedded base64
downloads/video by exact decoded byte hash/count and declared MIME/
download name. Compared versions distinguish unchanged binary payload
with changed metadata/label/placement from changed bytes, including
late native diff pages and competing merge branches/selected output.
Record subtree hash checked before decoding base64, strict local budget,
no actual media/file codec, playback, executable markup, clickable
download or external resource. Unknown or malformed data fails closed,
format/safety not certified. Descriptor is display-only: exact semantic
merge/export and complete audit identity scheme unchanged. Actual
provider/VM fixtures prove UI summary and untouched originals. Optional
real desktop DOM fixture authored, native host pending.

## Restart stale local visual reviews (29 Dec)

Explicitly selected local diff/merge panels now expose a single narrow stale
page action to recapture the same file names from saved bytes. Native exact path
and digest confirmation, no redirected/alias/dirty/missing/unsafe file, and
retained stricter conventional-pair proof. New independent session before old
closure; old choices, approvals, paging and files remain untouched. Direct
programmatic captured previews remain inert. Optional native paired driver
exercises the actual new button; physical validation remains distinct.

## Portable offline two-way visual diff (29 Dec)

Standalone new-only local HTML report: exact four selected saved file snapshots,
shared bounded inert visual renderer, SHA-256 receipt and exclusive verified
output. Original inputs unchanged. Generated labels omit directory paths; source
and notes still private. No live host actions or full paging. Native and
offline review have the same comparison identity. Test real CLI and shared
exclusive-output writer; physical browser verification remains separate.

## Optional sequential web verification plan

`node check-spectral.cjs --web-shards` retains the same whole registered
web suite and counts its aggregate as one core group, but executes deterministic
whole-module partitions separately with finite group ceilings. The legacy
`node check-spectral.cjs` remains the default all-in-one path. The opt-in
runner verifies a stable registration-plan digest, exact case IDs/order and
runtime receipt for every shard; unknown, missing, duplicate, malformed,
failed or timed-out partitions fail the aggregate. It is not a resumable
archive-level proof; run it on the same independently checked extracted
release. Never treat a partial partition as a full passing web suite or
combine receipts from different release bytes. Direct `test/run-tests.js
--plan-json` lists the exact plan, and `--shard ID --plan-sha256 DIGEST`
is for focused diagnostics, not complete release promotion.

## Pinned Git offline visual review

Standalone explicit history or pinned-baseline-versus-saved-worktree command
writes only a new verified local HTML report outside the selected repository.
Uses existing exact Git reader and native visual comparison, static no-host
mode, exact evidence and output receipt; later ref movement never retargets
pinned capture, saved working files rechecked. No Git/index/source writes.

Test fixture hygiene: nested quick clipboard and direct delete tests own their
disposable attachment folder throughout execution and clean it in finally,
rather than accidentally recreating the already-removed ordinary paste
fixture folder. No application behavior change; actual assertions unchanged.

## Fixed local PNG preflight for future native Tk parity

Offline local helper and Tcl typed-response proof, no new listener grants,
no widget edits and no media insertion claim. Exact bounded PNG input
canonicalized by the existing bounded host validator; literal alt/identity
and original/canonical bytes/digests preserved. Tcl invokes fixed shipped
helper with typed binary stdin, verifies closed reply, exact base64,
independent digests, dimensions/pixel limits, canonical three-chunk PNG
envelope and CRC. Future native insertion must first preserve alt semantics
in existing HLT or an explicitly reviewed compatible representation;
then prove exact source neutrality, owned-only rollback, and native save
persistence. Do not expose unsupported capability in hello.

## Native image semantic metadata representability proof

A bounded literal typed image ID, alt and canonical transport digest can be
expressed as a reserved no-style tag over exactly one existing native image
atom, using ordinary HLT P/S/I or EI//S grammar. Pure codec rejects malformed
or noncanonical tags, invalid text, wrong atom/span, duplicate IDs or digest
drift. Actual existing serializer, strict named-file restore and guarded
style/media Save plan exercised in scalar and UTF-16 headless native models
with referenced and embedded images. No new HLT token, no grant, no actual
native media insertion. Physical Tk decoder and widget validation, explicit
metadata-aware insertion/rollback, literal HTML exporter alt and HLT diff
interpretation remain future work. Existing untagged images unaffected.

## Native semantic image metadata in literal HTML export

The actual legacy exporter now reads complete reserved image-tag dump spans,
preflights the exact bounded mapped local PNG, and requires the canonical
transport digest to match. Emits canonical image bytes, stable namespaced ID,
literal escaped alt and accessible label, without a metadata CSS wrapper or
any compiler-visible source. Clipped, duplicate, styled, non-image or stale
metadata refuses export rather than silently fabricating or consuming it.
Legacy untagged images unchanged. Headless full exporter and prior HLT
roundtrip verified; optional native photo/tag HLT fixture added, not yet
executed on physical Tk. No new remote grant, HLT token or insertion adapter.

## Semantic image labels in native HLT comparison and merge

Ordinary HLT P/E, S//S and single I/EI image atoms now have a dedicated
bounded semantic-image review proof. The actual review refuses stale,
clipped, styled or ambiguous metadata and independently canonicalizes the
exact referenced/embedded PNG before rendering. The review projection
makes alt changes readable without altering the plain/source projection,
retains exact token identities and shows the full literal ID, alt and
canonical digest in the captured metadata inspector with stale indication.
Reference bytes/identity are captured and rechecked, rebased merge and
side candidates are verified before writing, and output aliases to image
dependencies refuse. Invalid semantic preview falls back, and no incorrect
digest is silently retagged. Existing ordinary HLT and callback arity
for cases without image dependencies remain unchanged. Actual headless
review and guarded merge regressions pass; native inspector GUI is still
unverified. No new HLT grammar, source mutation path or SIP grant.

## Local native PNG foundations (no capability grant)

The existing v1 tag digest is a verified canonical transport encoding, not
a hash of decoded pixels. The old PNG canonicalizer preserves filter bytes
and RGB/RGBA representation; same decoded samples may have different
canonical hashes. Independent tests reproduce that limitation. A new
separate bounded exact RGBA sample digest normalizes all five PNG filters
and RGB to opaque RGBA, preserves even invisible transparent RGB, hashes
domain + big-endian dimensions + samples. It does not change SIP storage
or wire bytes. V2 semantic tags and a typed local bridge are future work.

Independent local-only typed PNG stage validates the whole batch before
mkdir, bounded canonical bytes, generated exclusive names, exact byte
readback, source/companion generation and local parent identity. Explicit
verified owned-only rollback never removes foreign replacements; changed/
uncertain files preserved, destructor not deleting assets. Existing note
stage unchanged. Independent ownership proof captures all protected state
first and normalizes only proved newly staged image cells, their one-cell
tags, mapping and evidence budget, preserving original anchors, order,
all prior media, marks and styles. Headless models retain transport bytes;
physical native photo pixel identity remains unverified. No widget
placement, HLT format change or live grant. Actual Tk also requires
image_shrunk thumbnail mapping/photo proof before placement.

## Explicit versioned decoded-image metadata through HLT review/persistence

A fixed bounded typed Node/Tcl PNG sample-proof bridge returns only exact
input binding, decoded RGBA digest and dimensions, not arbitrary paths or
raw sample payload. The explicit reserved v2 tag includes a distinct
rgba256 marker; legacy v1 tag/codec retains canonical transport meaning
and default v1 proof continues to refuse v2. Mixed explicit-version plans
reject duplicate identities and require the matching typed digest. Actual
HTML exporter, HLT review and guarded merge, strict native v2 restore and
guarded v2 persistence now use the selected version's proof. A same-pixel
re-encoding can pass v2 without relaxing v1. Strict v2 restore preflights
before widget mutation, checks actual native photo samples and retains
exact embedded transport bytes; unsupported partial/tag-only transforms
refuse. Guarded referenced v2 Save verifies both exact mapped revision
and actual photo samples; existing v1 exact byte requirement unchanged.
Headless models and independent equivalent PNG encodings passed focused
tests. Physical Tk decoder/re-encoder, overview thumbnail map and actual
native local insertion/owned rollback remain unverified. Local typed
stage and ownership are still v1 conservative; no v2 generation is
enabled through SIP, and no new grants or HLT token grammar.

## Local native v2 image placement prerequisites

The explicit trusted local v2 PNG stage and ownership descriptor keep
exact staged transport identity plus independently verified decoded RGBA
sample identity, allowing actual native-photo re-encoding only if the
samples match. Default v1 local stage and ownership remain conservative.
The read-only image placement planner resolves typed source indexes with
old rich affinity and checks the exact source prefix/suffix, derives
protected coordinate from Tcl source units plus preceding old native
rich cells, and supplies descending placements preserving same-anchor
order and expected partial-batch media.

Native overview proof independently verifies the 3x nearest-sample grid
and exact prior thumbnail map/photo and global image-name set. Local
fixed Text/photo hooks preflight full sample identity and overview after
native decode, before exact generated native cell placement; map full
photo and thumbnail, add a single no-style semantic tag. Owned removal
refuses anything other than the exact owned cell, verifies global name/
in-use state and retains uncertain sidecars/photos rather than guessing.
No app activation, dirty hook, SIP grant or automatically deleted
sidecars. These are headless focused proofs of actual local hooks; physical
native Tk PNG re-encoding, thumbnail downsample and rollback are still
required separately before any live native grant.

The actual local-only transaction now composes those prerequisites:
whole batch typed stage, exact anchor plan, preflight old evidence and
photo namespace, reverse-index owned placement, full source/order/
protected material/overview capture and proof after each step and
before/after each removal. Full reread brackets independent sample
verification. Clean second-placement refusal rolls back only proved
owned images and exact sidecars once prior state is independently
restored; partial thumbnail fault retains assets/draft explicitly
uncertain. After local stage ownership transfer late proof is checked
without deleting the now-transferred assets. Independent headless
transaction regression passed. No dirty hook, live SIP, actual native
display or remote grant; physical Tk verification remains mandatory.

## Local one-shot image undo and application dirty proof; physical gate

A local-only one-shot Undo binds exact prior and committed native source,
material and overview snapshots to a proved image batch. It removes only
still-owned images in reverse verified order, refuses later stale edits
without mutation, requires explicit invalidation after observed local
edit/Save/reopen, and never deletes committed sidecars. The experimental
local controller composes existing trusted lease, typed transaction,
fixed actual application ready/dirty/uncertain hooks and verified local
undo. Marks dirty without event pumping and rereads exact committed or
restored state before returning high-level status/logical IDs only.
Clean pre-mutation conflicts do not become false dirty failures; an
uncertain post-placement dirty proof retains draft/assets and revokes
the controller. No app menu, live listener, new remote image/undo grant
or implicit Save. Actual independent scalar/UTF16 Undo and scalar local
controller regression passed.

An optional physical Tk v2 image transaction fixture now accompanies
the proof (real decoder/alpha, native image name/index, overview grid,
same-anchor order, guarded I/EI Save and strict restore, exact source
and companion, clean and uncertain rollback). Current cloud cannot run
physical Tk due missing display/Xvfb; actual optional harness reports
missing prerequisites separately, not a product pass or failure.
Corrected v1 physical fixture to derive transport digest from actual
saved native PNG (not pre-decode representation). See
SPECTRAL_NATIVE_IMAGE_METADATA.md and WINDOWS_SMOKE.md. Updated AI
command guide precisely distinguishes current conservative V1/untagged
transport proof, explicit V2 existing-image decoded proof in guarded
Save, and native remote insertion still note-only. No wire changes.

## Explicit moved/renamed Git pair comparisons and three-way review

The historical and saved-working two-way review commands now support an
explicit earlier source/HTML and independently chosen later/saved pair.
Mapped three-way historical review likewise binds all six literal paths
to pinned commits, blob fingerprints, source/rich conflict choices and
the separately approved new-only output. Native palette and Workbench
commands and offline CLI flags are documented in SEMANTIC_DIFF.md. No
Git path heuristic, inferred pairing, missing-file fabrication, repo
write, checkout, index mutation or implicit export. Navigation to
historical source is read-only; mapped saved working files are checked
for alias/traversal, unsaved buffers and stale replacement.

Actual disposable-Git CLI, native extension host-model and Workbench
focused tests passed. Same-path commands retain their behavior. The
three-way merge still rejects outer shell differences, including real
renames that also modify saved sourceFileName/URI metadata. Do not
silently treat such differences as safe; a separate reversible native
path-identity preview handles its recognized four-token case below.
Actual graphical Windows VS Code smoke remains outstanding.


### Native path identity preview, explicit identity before source/rich merge

A separate read-only native palette/Workbench and offline page/JSON command
now handles genuine renamed native companion identity metadata where the
four known native identity tokens are the only outer changes. Exact
native generator/title, editor name and flat metadata filename/local URI
must match the explicitly selected branch source path. URI suffix is
parsed as data, never opened or executed. Every other shell byte remains
bound; each inert normalized copy has exact inverse, source/editor/rich
inventory proof. User chooses one original branch identity explicitly
before source and rich conflict rounds. Switching identity resets all
previous choices. The outer original history and inner normalized
review bindings are checked independently. The preview-only command has no export/audit, checkout, source or
companion write; unknown shell blocks. The existing
ordinary mapped merge/export still preserves outer shell and metadata
without inferred rebinding.

Actual local Git fixture using kdtree retains all 24 notes and 21 SVGs;
three-phase preview independently retains source edits, changed note and
SVG. The native host-model tests verify stale/forged choices, reset,
pinned read-only navigation, trust revocation and no export/audit path.
The offline visual page exercises all three downloads. Actual Windows
desktop UI not tested in cloud.


### Explicit new-only relocation export (separate local command)

A separate native/Workbench and CLI export option now recomputes the
exact three-phase relocation review and presents a distinct new-only
approval bound to the original history, chosen identity, normalization,
normalized input and annotation evidence, all choices, exact output
hashes, selected native portable filename and outside-repository directory
parent identity. The existing low-level publisher exclusively creates,
reopens and verifies source/companion, writes the receipt last and only
rolls back owned files. The native command requires a separate outside
parent picker and explicit final modal; stale choices and trust revocation
invalidate approval. The preview-only command remains unable to export.
Historical sourceUri is preserved only as metadata, not dereferenced or
used as output path. No checkout/index/ref/working-file mutation. Focused
actual CLI/host model tests passed; Windows graphical smoke pending.

### Explicit atomic deletion-versus-change choice

Stable-ID source-neutral annotation deletion on one branch versus changed
payload on the other can now enter explicit three-way choices when identity,
context, anchor and order prove. Restore via exact whole skeleton inverse or
unique raw gap; same-gap adjacent original records retain proven ancestor
order; converging distinct gaps or conflicting touched edits refuse. No
selected deletion is automatic. Complete reconstruction rechecks source and
retained inventory, verifies selected absent/present IDs and traces actual
original ordinals even when normalization adds/removes records. Native and
offline review identify the deleted alternative and show verified explicit
delete/retain evidence separately from output annotation checklists. Existing
new-only approval and receipt bind deletion proof. Actual kdtree preserves
all 24 notes if kept, removes exactly one only after explicit deletion,
retains all 21 SVGs and exact source. CLI, native host-model and audit/export
regressions passed; Windows graphical smoke pending.

## Windows ordinary save follow-up and efficient QA

Reproduced the user's exact “Cannot stage file in its original local
directory” warning when the Tcl tempfile implementation ignores its
directory template (per Tcl reference). Ordinary source and rich
companion now reserve literal sibling stages with exclusive create,
collision retry, same directory identity, exact staged byte recheck and
safe uncertain-stage retention. No system temp fallback or weakened
revision/source/companion guard. Actual ordinary rich-only Save tested
with wrong-directory tempfile simulation, collision owned by someone
else, late altered stage; source unchanged and recovered references
preserved. User received a one-file compatible hotfix and a safe
standalone HLT recovery workaround pending native Windows verification.

Also corrected the same directory-template dependency in HLT diff local
subprocess captures. Capture exact stdout/stderr in exclusive local
files, verify file and parent identities, release only owned captures.
Actual diff and historical Git retrieval tests remain literal.

The core QA runner now supports `--list`, `--plan-json`, exact `--suite`
selection and scoped `--receipt-json` with initial plan and individual
elapsed/status records plus aggregate. Default core/optional matrix
unchanged. Selection is explicitly a subset, not full verification.
See SPECTRAL_TEST_SELECTION.md. No native GUI success inferred.

### Competing same-ID new annotation choice

Both branches adding different payloads under one stable new ID now have
an explicit ancestor-omit/left/right choice only when each branch proves
the same exact atomic source-neutral ancestor gap, no existing ancestor
ID and no extra competing addition at that point. Whole-skeleton identity
or unique raw context independently prove the gap; distinct ID shared
positions, different projected/raw placement, ambiguity and ordering
questions still refuse. Verified explicit addition evidence is separate
from retained inventory review, binds original ordinals and new-only
approval/receipt. Actual walkthrough retains all original 24 notes and
21 SVGs, and either omits the new conflict or retains exactly one of its
two payloads. Native host-model and offline choices/approval tested; no
GUI certification or implicit file writes.


### Explicit order for independently added distinct rich annotations

A discrete one-gap ordering choice now supports contiguous groups of
distinct new atomic source-neutral annotation IDs, with independent
exact ancestor raw gap proof and disjoint IDs, preserving each branch's
raw order. User chooses neither, either or both with left/right order;
no default. Ordinary existing-payload groups still accept only
ancestor/left/right. Other mixed rich conflicts refuse; multiple distinct
proven groups now also have the independent proof below. Normalized source/editor and exact payload/order,
original ordinals, selected/omitted evidence rechecked. Native and offline
visual review labels both branch groups and order options; stale choices
invalidate old proof. Audit and new-only approvals/receipt bind explicit
order, also through native relocation identity/source/rich path. Actual
kdtree retains original 24 notes or 26 with both selected, all 21 SVGs and
source exact. Focused host-model/CLI proof passes, native graphical UI
pending.


### Multiple independently ordered new annotation groups

The multiple-group proof strips all recognized contiguous colliding
new blocks from each branch to a common raw skeleton, maps each group's
distinct unique ancestor gap independently and verifies relative branch
group order. Up to 16 groups, each choice explicit; independently retain,
omit, or order both payload groups. Same one-group manifest binding
remains compatible; multiple group IDs and choices are exact and
separate. Final projection, all ordered payload bytes, untouched records
and original ordinal provenance verified; audit and new-only receipt
include exact selected/omitted sequence of every group. Actual kdtree
two gaps add three chosen notes (27 total), original 24 notes, 21 SVGs
and exact source retained. Native host-model confirms independent
choices, stale reorder refusal and exact isolated publication; native
Windows graphical smoke pending. Mixed other competing rich conflicts
remain conservative refusals.

### Explicit ancestry preparation for anonymous native note identities
A shared immutable ancestor can now be reviewed to propose deterministic
stable note IDs without guessing identities across diverged snapshots.
The actual k-d tree example has 24 anonymous notes (483 inventoried
records), all can be prepared without changing source or the original
21 SVGs. The native command and Workbench expose an explicit per-note
picker; no selection default, closed rich editors and saved source,
exact bounded snapshot, separate new-only pair approval with receipt.
Equivalent read-only CLI and separate approved export. Source URI,
legacy metadata and active markup retained; no automatic migration,
live mutation, external listener grant or new canonical save. This
checkpoint requires independent whole-root and Windows-native testing
before claiming the physical GUI.

### Stable anchor compact Git display
Opt-in `spectral-textconv.cjs --compact-anchors` keeps the exact default
display intact while suppressing absolute line-shift churn for eligible
stable atomic annotation IDs at a unique normalized source neighborhood.
Ambiguous/anonymous or duplicate DOM ID records fall back to ordinary
coordinates. Real local Git fixture verifies an inserted source line
does not produce a spurious rich note diff and no repository state changes.

### Ordinary rich copy for email, no literal HTML button (user feedback)
Original Ctrl+C used a presentation formatter that expanded tabs/leading
spaces into NBSP. Restore the convenient ordinary rich MIME workflow,
but never substitute compiler-visible characters: apply only copied
source whitespace presentation spans, pre-wrap/tab-size with Outlook
spacerun hint, and exact source projection proof. No changes to media,
live editor, plain clipboard or line-yank behavior. Remove literal
Email HTML button/help command and point normalization refusal to Ctrl+C.
Windows email recipient and native clipboard verification pending.

### HLTdiff viewport stability (user feedback)
Reproduced old actual layout procedure oscillation 70/20 px across
repeated passes in an independent model of Tk dlineinfo including
spacing3. Intrinsic height now excludes effective applied spacing and
restores material natural spacing before choosing fixed point across six
panes. Owned transient padding reset on new document; no material tag
collision writes. Coalesced timer and main-pane-only scroll reports,
programmatic clamped target suppression, gutter wheel delegation,
horizontal viewport ratio/clamp, and autoselect highlight without
recenter. 22 focused headless checks actual Tcl procedures plus existing
HLT source/revision/metadata guards. Physical Windows GUI pending.

### HLTdiff clipped display line safeguard
Tk's dlineinfo reports a bottom-clipped height for a display line extending
past the visible window (Tk 8.6 tkTextDisp.c, TkTextDLineInfo). Require next
visible logical line and exact y distance matching reported no-wrap height
before deriving padding. Otherwise do not modify the uncertain line until
fully measurable. 25 headless actual-procedure checks (including prior
oscillation, partially visible oversized line and material spacing
changes), extended optional native oversized image test. This is a
defensive refinement, not a claim that the earlier Windows fix failed.

### Mixed independently proven order and ordinary stable atomic choices
Refactored strict and mixed order proofs to shared exact ancestor gap,
normalization and original-donor routines, validating all 25 old
strict two-group outcome combinations byte-for-byte. The mixed chooser
advances from explicit distinct-ID order groups to disjoint existing
stable payload/deletion alternatives only after exact order-normalized
input evidence. Outer ordinary IDs bind that stage. Changing order
clears old Stage 2 choices, invalidates preview/export, and requires
a fresh stage. Independent digest validation and separate order/ordinary
decisions in complete audit and isolated local/historical export receipt.
Actual native-host model, offline page, and renamed pinned Git receipt
tested; physical Windows graphical display remains pending.

### HLTdiff merge side guard false positive (user feedback)
Exact user error “The left review side has unsaved edits” reproduced on
actual HLT serializer and guard by altering only Tk Text dump
segmentation at internal alignment/current-highlight tags, selection and
insert marks. These ignored display events split adjacent T tokens; raw
list equality was stricter than actual literal material equivalence.
Canonical rendered evidence now coalesces only adjacent T tokens,
never crossing real style spans or embedded atoms; material styles,
global metadata, image payload and source edits still block. Unchanged
side Save retains exact original file bytes. Actual headless 9 checks
including true edit refusals, previous metadata50 and plain guard48
compatibility pass. Optional actual native Tk test added.


### HLTdiff integrated lower-third merge preview (user request)
Replace the separate merge toplevel with a vertical main-window
panedwindow. Comparison remains on top; merge controls and editable
raw/rendered review share a lower pane. One bounded initial sash placement
targets two-thirds height; no continuous resize or scroll feedback.
Dismiss or toggle hides without destroying/replacing raw or rich text;
reopening remembers the last divider ratio. Existing merge-choice and
save guards remain unchanged. Test actual Tcl constructors and lifecycle
with deterministic geometry, plus optional real Tk display test.

### HLTdiff material style variants and best-effort recovery (user feedback)
Exact Lunar Data Pipeline demo reproduced user's conflicting todo
background and code background refusal. Automatic choice builder now
keeps selected global metadata and preserves selected material via
collision-safe deterministic branch style aliases, checking configured
effective style options for each active material interval. Priority
mismatch retries branch-local ordinary styles; semantic link and image
identities are never renamed. Global metadata approval remains separate.
An explicit unresolved parseable raw draft recovers read-only per token
pair, skips invalid style options/unmatched span records, uses first
valid conflicting definition only for display, preserves later material
and leaves raw unchanged. Failed native rich recovery falls back to
literal text and opaque markers; malformed unparseable lists and
historical-reference restrictions remain raw evidence. Provisional
rendered-to-raw sync and Save are refused; corrected raw re-verifies.
Actual demo source projection including rich atoms preserved; native
Tk physical verification pending.

### Explicit rich save authority (user feedback 30 Dec)
A directly opened standalone Tcl/Tk .hlt document is now a local rich-first
binding to its suffixless source. Rich Save creates a missing source,
or on a competing source version asks for explicit authority and preserves
exact previous bytes in a separate sibling recovery. Ordinary plain-source
open/reconciliation and remote SIP Save guard remain unchanged; no remote
write authority from a recovery-only binding. Companion conflicts and failed
loads still refuse; late changes prevent takeover.
In VS Code the local rich Ctrl+S (not remote request/reply or typed Save)
can intentionally commit both views despite a competing saved or unsaved
plain source, with a native confirmation and independently verified
recovery copies of old saved source, unsaved buffer, old companion and
rich candidate; missing bound source is exclusively created. Native
version-bound source edit, exact persisted content and guarded companion
write remain separate, with partial states honest. Clean original workflow
unchanged; ordinary plain Ctrl+S never overwrites rich companion.
Ctrl+Alt+Shift+R now opens/reveals exact rich editor from clean plain source
or refreshes existing rich editor; dirty plain source remains unsaved until
user saves it. macOS Cmd+Alt+Shift+R.
HLT next-safe-block recovery also contains per-atom index proof for
provisional native failures and text-only fallback for stale semantic images
without loading unverified pixels. Earlier full c397 matrix caught two
stale-image fallback-mode regression expectations; now guarded fallback
is explicit, with original semantic proof retained, and both image suites
targeted. Effective style priority proof visits active tags only; 64 exact
demo mixed choice patterns and large style inventory exercised.

### Standalone saved HTML companion
Explicitly selecting a proper saved Spectral HTML companion now opens
its verified rich original even when an existing plain source differs;
ordinary source opening retains safe reconciliation. One-shot intent
bound to exact companion fingerprint, no write during opening existing
source, and existing open rich draft remains intact. If adjacent named
source absent, a native explicit confirmation creates it exclusively
from exact verified stored source; never follows embedded sourceUri.
R3 targeted missing/cancel/race, original rich mismatch/save, shortcut,
late companion/native cancellation recovery tests. Ordinary no-conflict
save compatibility retained in nonlocal or untrusted contexts while
explicit conflict authority remains local trusted active only.

### Default-disabled remote evaluation quarantine
Both unsafe legacy network listeners require an explicit local developer
process opt-in before the still-mandatory native modal/headless fixture
flag. Ordinary typed SIP runtime and code-local JS/Tcl editor tools
unchanged. No received request can turn on the process gate. Remove the
gate during pending confirmation or before further dispatch to revoke;
typed mode exclusion, loopback-only, deadline and native trusted active
view remain. Actual Node/Tcl tests cover default denial and modal/revocation.
Never instruct an AI to use or enable the unsafe prototype.

The optional physical VS Code compatibility fixture explicitly checks
the developer-only legacy gate and enables it only inside its isolated
test process, restores it on exit. Rebased gate tested against current
human rich-first save, standalone companion opening, typed note/source
proposal and current-name Save guard. No production eval start by
default; no command-protocol permission expansion.

### Standalone browser source-safe file transactions (30 Dec, candidate)
- Exported HTML no longer persists ephemeral cursor/line-number markers; only the cloned document is cleaned. The existing rich annotations and media remain intact; import clears obsolete transient markers.
- Deferred local file reads cannot overwrite newer editor contents, styles, filename or drifted range endpoints. On a stale load, nothing is replaced or inserted and a clear retry status is shown. Ordinary chooser order preserved.
- Download status accurately says requested, not saved to disk, with temporary anchor/blob URL cleanup.
- Three focused headless tests execute the production export and load callback including deferred edit race and unchanged multi-file order. Physical-browser parity additions cover transient marker save/reopen and a deferred-file race; only run on a valid browser executable. Native Windows pending.
- Next: a single-source byte-authority mode for standalone (not implemented in this candidate).

### Source-aligned rich preview lanes in local visual diff and merge (30 Dec)
- Actual native saved-file two-way and three-way panels reconstruct exact physical source rows adjacent to verified source-aligned rich records. Side-specific line and record paging, explicit unplaced evidence, current session/revision and native selected-input recheck before/after. Three-way originals and separate exact merged preview only when choices verified; dirty choices immediately hide current merged view, stale pager retired on new revision. No input writes or added adoption permissions.
- Closed approximate source highlight styling (canonical colours, bold, italic, underline, strike) from literal hash-verified attribute evidence at exact ranges; no original CSS/layout/script/URL, bounded style slices, unknown style stays evidence. Existing independently safe static SVG and re-encoded PNG thumbnails, note/typed explanation text, opaque and uncertain records explicit. Actual k-d tree exact source replay across complete record paging, 24 notes and 21 SVGs retained.
- Six lane tests pass; nine focused actual native host/VM tests pass, including full two-/three-way source-aligned request/DOM and stale choice checks, prior merge conflict/receipt/security regression. All 40 native mock diff tests passed at prior phase. Actual optional native desktop drivers now require rendered preview evidence, syntax checked but physical VS Code not available in cloud. Exact full regression pending. Historical panes and guarded full output adoption future tasks.

### Tk prospective open validation (30 Dec)
Selected ordinary source/companion and standalone HLT preflight before clearing current editor after local authorized save/discard choice. Exact prospective source/companion snapshot, selected HLT folder grammar/reference proof, context restored, invalid/missing UTF8 source and malformed/missing-reference HLT refusal preserves prior document/binding/dirty state. Popup policy, actual strict restore and later drift guard remain unchanged. 97 actual dispatcher headless real-file assertions pass (previous85), no native Windows claim.

### HLTdiff read-only heuristic syntax recovery (30 Dec)
Previously best effort handled valid Tcl lists with style/span/atom errors, but genuinely malformed Tcl list had raw-only fallback. New bounded heuristic seeks earliest independently parseable newline-start native blocks, including later valid material after multiple damaged intervals. Show original damaged excerpt markers, omit all ambiguous attachment/external/embedded claims, preserve source raw pane, close inferred spans through damaged interval, never eval and no strict sync/save. Existing verified style merges and provisional valid-list behavior unchanged. 150 semantic headless assertions pass, previous140; two damaged intervals and styled later material recover; raw untouched, actual native Windows pending.

## 2026-12-30: Current HLTdiff selection outline

The active difference now has a thick bright-orange (#ff7900, 4 px) outer
outline in both main panes. Previous/Next (and automatic selection) move the
outline; visible boundaries follow variable row height and scrolling. Clipped
edges are omitted rather than implying the end of an off-screen diff. The
strips are geometry overlays, not document tags or embedded objects: they
never change source, rich styles, layout padding, or serialized content.
Focused headless geometry/navigation coverage and a native optional Tk test
are included. Native Windows visual confirmation remains pending.

## Experimental rich layout review candidate

An opt-in native saved-file two-way rich layout panel and three-way branch +
ancestor/verified output panel are available in this candidate. Safe typed
original DOM and CSS/SVG in script-free, network-free sandbox frames;
trusted source/rich geometry cues and current orange correspondence connector,
linked scrolling with strong match and exact replay line hints. Exact snapshot
and current revision guard; unresolved or stale merged layouts never shown as
current. Existing technical source-aligned views and guards remain unchanged.
Native display verification is pending in an environment with Chromium and VS
Code; headless host and typed DOM tests do not certify native pixel fidelity.

### Standalone browser exact-source authority (experimental candidate)
A new Source file menu explicitly opens exact single UTF-8 source or nondestructively binds existing rich view to a chosen source only when the raw logical EOL-normalised projection is exact. Local File.arrayBuffer and fatal/reversible UTF8 preserve BOM and original bytes; source-neutral edits download original bytes, deliberate source changes require exact candidate proof and a separate local before/after review then rechecked confirmation. User-chosen current source name only; browser download request, not physical disk save. Mixed line ending changes involving added/removed lines refused. New source opening explicit replacement consent, prior rich recovery JSON plus prior original/candidate source if verified, one-slot in-memory recovery until next opening/page reload. Bound authority cleared on document replacement/rename. Rich HTML export still independently saved without source authority metadata; after reopening rebind to exact source. No remote commands, no new external communications, no implicit file overwrite. Shared Node source projection reused via reproducible generated embedded browser script (self-contained; no external module download). Focused model and actual callback tests; actual optional browser regression added, native browser/Windows not yet verified. Do not describe as integrated release until full root and browser checks.

### Standalone offline startup and optional existing S3 workflow (isolated candidate)
No automatic AWS SDK fetch on local editor launch. Only explicitly invoked S3 Save/Load after literal configuration and local operator consent may fetch the pre-existing fixed vendor SDK; network/load errors are explicit and retryable, local editor still usable. Validate literal region, exact editor/config snapshot before transmission, S3 upload exact selected rich snapshot and truthful later-edits status. Delayed S3 reads cannot overwrite newer local draft and local confirmation required before replacement, clear source binding and transient/old undo state on actual replacement. User-selected S3 rich documents remain a trusted legacy HTML workflow, not an untrusted sanitizer; separate script isolation/HTML sandbox would be future hardening. Three actual callback tests with mocked SDK (no external requests), including optional startup, refusal, retry, configuration drift, stale edit and exact upload/load behavior. No real S3/credentials/browser call executed.

### Standalone exact-source companion interoperability (experimental)
A separate Download verified companion HTML action on an unchanged exact
bound source constructs a version-1 source-bound Spectral HTML envelope
with an exact framed editor div and escaped literal metadata, no path
authority and static no-script/no-network policy. One delimiter newline
each side preserves leading/trailing source material for the existing
VS Code lexical envelope parser. Actual standalone callback and independent
VS Code inspection verify exact BOM/CRLF/leading/trailing whitespace,
literal script-like source and note identity. Code changes deliberately
refuse companion download until reviewed source is downloaded and the
matching file rebound. Ordinary rich HTML export unchanged; original code,
rich DOM and files never written by this action.
### Native passive reference capability (experimental candidate)
Literal HTTPS or editor-ID targets with exact canonical inert markup and
stable identities, local indexed insertion with source-preserving
transaction/rollback, explicit local save/reopen and plain-source
reconciliation, semantic diff/merge and original-layout reference target
shown only as trusted literal text. Human local native link click resolves a
unique current ID and needs separate native exact URL confirmation for external
HTTPS. An explicitly granted separate link-only typed loopback session admits
only inert indexed link insertions, no Save/source/other payload grant, no
remote navigation. Exact idempotent receipts, Node/Tcl clients verified. Tk
listener remains note-only; no automatic external navigation.

### Native Tcl/Tk passive reference proof (not a live grant)
Local bounded Node canonical reference helper and independent Tcl
verification use existing typed canonical HTTPS/editor-ID semantics and
an inert versioned literal text carrier in the existing N sidecar format.
Legacy HLT can read this as an ordinary note; no incompatible token,
remote link grant, link activation or legacy followTarget/eval. Existing
exclusive N stage and protected native placement verify exact carrier,
source/index/affinity/ownership, rollback and changed-file recovery. Actual
application HLT N/EN save/restore retains exact carrier bytes and source
offsets; legacy button still showFile only. 155 local assertions cover
fixed Node/Tcl preflight, stage, scalar/UTF16 transaction and actual HLT
roundtrip. Native user-facing reference inspection, click confirmation and
separately granted Tk link session remain future work.

### HLTdiff passive reference semantic review (candidate)
Verified existing N/EN reference carriers are shown as inert Ref buttons in
the actual original and lower merged rich panes, with captured literal
label/target/identity digest popup, exact raw token preservation, no
navigation or execution. Review projection and document inspector expose
semantic target differences and raw identity; only direct locally generated
.spectral N sidecars and embedded EN recognized, other paths remain
ordinary raw N evidence. Bound scan, malformed carrier marked unverified,
raw N/EN material always retained. Captured sidecar bytes and missing
existence guard the review/merge/side commit; late change/appearance and
output alias refuse, exact selected original source and HLT stay intact.
No new HLT token, no Tk listener link grant. Native Ref visual test added,
Windows GUI remains pending.

### Native local passive reference inspector (candidate)
A native barebones N/EN note click now recognizes exact versioned typed
reference carriers under the current named document's configured direct
sidecar folder. The existing N button/HLT bytes and ordinary note workflow
are unchanged. A bounded sniff distinguishes ordinary notes (including
large notes); a canonical carrier is verified against exact file bytes
before and after parsing; malformed, drifting or unsafe local candidate
paths fail closed. The fixed read-only Tk text popup shows the label,
literal target, ID and digest, with explicit Copy exact target only.
No sibling HLT override, external launch, editor-ID navigation, new wire
grant, file mutation or target evaluation. Headless actual native N/EN
restore/click/save proof; optional physical Tk check registered.

**Local experimental typed reference insertion.** Insert > Insert Passive
Reference (experimental) opens a local dialog with label, HTTPS/editor-ID,
strict source line.column (default from source-only caret), and explicit
before/after enrichment affinity. It binds one verified current named
document and exact revision; an active/new legacy or SIP transport,
independent document edits, invalid/non-link payload, wrong target/index or
stable ID conflict refuses, preserving all old data. Canonical typed carrier
is passed solely as literal zero-source N bytes through existing protected
native note transaction, full exact source/attachment inventory and actual
ordinary Save/reopen. Existing references and generated IDs remain distinct;
latest local undo preserves sidecar recovery and is stale after ordinary
Save or edits. Insert > Undo Latest Passive Reference (local). No remote
listener grant, target launch, automatic Save or arbitrary file access.
Headless actual controller and menu callbacks tested; native physical dialog
is optional and remains unverified where no Tk display is available.

### HLTdiff: captured portable passive reference evidence (candidate)
Direct generated .spectral text note names now include native restored
EN-to-N carriers, with bounded strict typed proof. A rebased N in merge can
reuse only an exact, lexically matched already captured comparison-side
path (never a new outside target or symlink alias). Literal output
references and original raw tokens remain unchanged, with side and merge
precommit guards. Best-effort style recovery retains verified Ref buttons;
a stale captured sidecar is localized to inert Ref? with target hidden,
later rich styles and source text retained and raw output not writable.
Even unchanged raw merge text rechecks observed reference dependencies
before reusing a clean preview. Independently opened rebased paths outside
the direct sidecar folder remain legacy N unless captured in that review.

### Experimental native Tk passive-reference-only command session
The default native SIP note-only and separate notes + established companion
Save grants are unchanged. A distinct experimental local consent menu now
offers a link-only capability; it cannot combine with Save, note or media
insertion, source mutation, arbitrary paths or navigation. Exact hello
advertises only link and rich.insert; no listener unless explicit local
approval, verified current named source/revision, and no existing command
transport or pending local reference dialog. Separate grant transition
retires the old adapter/undo only after consent; committed sidecars remain.
Actual protected canonical N carrier via local ReferenceController, strict
receipt, no-pump dirty marking, exact idempotent Node/Tcl CLI replay, stale
revision/source drift revocation, ordinary human Save and local one-batch
undo. Actual local menu confirmation/mode exclusion and both external
clients tested in headless model, not a native Windows display certification.
Full scope and examples in the updated AI Command Client Guide.

### Rich-layout review navigation (candidate)
The separate faithful two-pane and four-pane VS Code webviews now
navigate code and rich changes together in source reading order, rather
than all rich records followed by code hunks. The host computes exact
source-line labels from raw coordinates and left anchors; right-only
changed spans use monotone source-replay order (only navigation, never
an inferred match), with estimated/unanchored ordering clearly identified.
Each row has a bounded searchable-by-native-select Jump to change list,
All/Code/Enrichments/Formatting/Unpaired filter with explicit complete
counts, accessible Alt+Up/Down and focus states, and stale note preview
cleared on selection. A one-sided change scrolls the other pane for
nearby context if linked scrolling is enabled, with no fabricated second
marker/connector. Filtering is presentation-only, no source, author markup,
CSP, merge choice or input authority change. Headless actual renderer
entrypoint and source-order tests cover real k-d tree note changes and
all 483 identities/24 notes/21 SVGs. Optional physical browser/VS Code
driver extended for direct jump and keyboard navigation.
The current faithful four-pane merge also shows exact host-derived counts
of unresolved source/rich choices and mixed-stage guidance, without
exposing choice IDs or adding a write/choice dispatcher. A context-changed
explanation is clearly flagged for human review, not claimed incorrect.

### Faithful visual merge: preview-only conflict choice controls (candidate)
The original-layout parent webview can now show a bounded catalogue of
the actual current source/rich conflict IDs, labels, exact/abbreviated
literal alternatives, and current selections. No two-way visual stop is
guessed to be a three-way conflict. A single explicit alternative choice
rebuilds the complete authoritative checkedChoices manifest, verifies the
same six saved snapshots and live-dirty state, uses the original review
compute/revision/retirement path, then opens the refreshed faithful layout
and synchronizes the original technical panel. Source choice changes
discard old rich selections; mixed order changes retire unrelated atomic
choices. Stale/forged/unknown/out-of-catalogue actions refuse. Technical
unsent choices retire even an automatically refreshed visual pane.
No path/Save/export or arbitrary manifest authority is granted. Only
explicit original-review export may write a new folder, under unchanged
guards. Offline demos remain read-only. Actual host model proof includes
both source-first and mixed-order visual workflows, stale/dirty refusal,
automatic refresh and original bytes unchanged; optional physical native
choice button test registered, Windows/VS Code actual display pending.

### Exact conflict-to-branch visual navigation (candidate)
- A current host conflict can reveal its corresponding original branch layout stop only after an independent exact evidence match. Source groups are recreated from the same three source snapshots, group IDs/ranges and alternative hashes checked, exact base-to-branch edit replays account for earlier changes, and the complete difference of both alternatives must be a scalar-safe single local hunk with identical raw ranges and hashes in the actual two-way diff. Both typed source cues must have verified geometry anchors. Multi-hunk, boundary-crossing, omitted or unresolved geometry remains unlinked.
- Ordinary named atomic rich conflicts require the unique exact ID, kind and original raw hash on both original branches, a strong pair, and one exact review stop. Aggregated order, anonymous, deleted, ambiguous or rebased raw payloads without exact originals remain unlinked.
- "Locate conflict in branch panes" navigates only; it never posts a host message or changes a choice. It resets a filter if necessary, highlights the existing selected stop, and scrolls the branch row into view. Detached, disposed or asynchronously superseded controls cannot navigate. The original merge authority and separate explicit export are unchanged.
- New exact group tests cover shifted/repeated source, common alternative prefix/suffix, multi-hunk refusal, tampering, ambiguous/deleted/aggregate records; current host model provides exact source and rich location. Optional actual VS Code native driver now locates before submitting the preview choice. Physical native verification still pending.
- Real original k-d tree walkthrough has all 24 legacy notes without stable editor IDs. Two separated competing note edits are conservatively blocked by current rich merge despite unique anchors, not falsely linked. A future narrow anonymous-note exact-slot proof (all non-payload bytes/structural context and source invariant) or explicit stable-ID migration is required before offering those choices.

### Legacy anonymous note exact payload-slot merge (isolated candidate)
The original k-d tree walkthrough contains 24 old note buttons without stable IDs. Existing review refused competing edits even when unique source anchors existed. New note creation already assigns IDs; explicit identity promotion remains useful before general structural edits. This narrow alternative does not change IDs or use nearest anchors: the exact common source, outer shell, complete editor skeleton after removing only the canonical UTF-8 base64 data-message payloads, and every inventory ordinal/type/anchor must agree. Only strict native anonymous note buttons at distinct unique zero-width source offsets are eligible. Repeated anchors, untracked markup or named payload changes, moves, source divergence at the slot proof layer, invalid UTF-8, duplicate attributes and other unsupported states refuse.
Five focused tests plus actual headless host preview test verify independent source-neutral selections, partial manifests, exact same-source preservation, 483 real k-d tree identities/24 notes/21 SVGs, output annotation origins, and a new-only explicit export receipt with all six originals unchanged. Complete anonymous-slot evidence is checked by the existing audit and bound into new-only normal/historical/relocated export approval and receipt. No remote/grant expansion. Native physical tests and exact entire suite remain pending. Mixed structural cases remain outside this exception.

### Exact legacy note conflict location in the original branch layout (isolated)
- Recompute the bounded anonymous payload-slot proof directly from all six verified original snapshots, not from a two-way unique-anchor guess. Require identical authoritative source on all three, exact original/normalised companion hashes and zero source rebase, same group IDs/ordinal/offset and original raw note hashes.
- Each existing weak note's two visible candidate stops must be unique, unpaired, same exact ordinal, exact branch raw hash and source anchor, with unchanged anchored provenance. Only then join the two original branch stops and provide the local Locate action; preserve all other visual evidence and refuse incomplete/truncated/conflicting tables. No stable ID promotion, no generic two-way inference, no file/write/export authority.
- Four focused pure cases and the actual headless host partial/final workflow pass; Locate controls tested for all exact bases and stale callbacks. Actual older k-d tree test now also asserts the two paired original rich note slots without changing 483 identities. That added fixture check and the entire combined matrix still await execution after the parent verification gate.
- Combined focused verification on exact isolated candidate after clean parent 1017 web/89 supported core rerun: 28 focused location, proof, controls, navigation cases (including actual k-d tree two paired original note slots and 483 identities) plus 71 actual registered host/semantic cases all passed. Full independent complete matrix pending before release certification.

### Ancestor versus verified merged legacy note payloads (isolated prototype)
- The lower faithful visual row can join the exact selected anonymous note slots with their ancestor only after all six original saved hashes, unchanged source/zero rebase, exact original group identities and current complete choice manifest are independently checked. Recompute the narrow slot proof for these choices, require literal selected companion bytes/hash to equal the actual verified merged candidate, verify exact note-slot audit evidence, and require unique matching existing weak stops on both typed views. A retained ancestor choice creates no changed marker. Unrelated automatic changes and all ordinary two-way candidate identities remain unchanged.
- Six pure focused visual cases and the actual headless host final-output model pass. Real k-d tree output-pair assertions added but not yet executed; whole exact matrix pending. Never modifies either file, inserts no ID, and does not broaden publication or remote authority.
- Actual additional real k-d tree lower-row test passes (two exact selected anonymous note correspondences and unchanged source/483 identities/24 notes/21 SVG), alongside six pure visual and two actual headless host cases plus five slot proof cases. Private offline actual authored renderer demonstration contains unresolved branch and final selected output pages, read-only; not native screenshots or physical Windows certification.

### Navigate selected verified legacy note results directly (isolated prototype)
- In the genuine current merge layout, a proven exact selected anonymous note conflict has a separate **Locate selected result in merged pane** action when its selected note has a verified changed marker in the lower row. The branch Locate action remains separate. A verified ancestor-retained note shows an explicit no-changed-marker status instead of a fabricated output stop. Both actions are fixed-row local scrolling/navigation; no choice changes, host post, Save or export. A pending/unavailable output or stale callback has no output action.
- Six pure visual proof tests, five actual choice control tests including disjoint branch/output routing, retained state and stale callback refusal, and the actual headless host alternative-to-ancestor retained transition pass. Complete independent matrix pending.
- Combined focused rerun after exact parent gate: 6 anonymous visual proof + 5 actual choice controls + 5 slot proof including real k-d tree + 4 actual headless host tests passed (20). Actual retained ancestor transition and row-specific selected-output location verified. Native optional driver syntax passed; whole independent matrix pending.

### HLTdiff: selected merged rich line location (isolated)
- Fixed a concrete accuracy problem: selected merged preview highlight previously counted physical newlines inside serialized HLT tokens (including embedded reference payloads), and failed to advance the ancestor cursor over preceding unchanged material before later hunks. Adjacent chunks with no terminating newline could also shift an approximate range.
- Replays actual selected HLT material slices and preserved intervening ancestor material, counting only literal text newlines and native embedded cells for logical rows. The computed line-shape must equal both the exact current automatic raw merge and the verified clean rendered material, with captured original and side-draft guards. Dirty/provisional/recovery, stale capture, empty selection or geometry mismatch clears/withholds the marker, never clips a wrong marker into view. Only the existing rendered choice flash changes; merge computation, raw preservation, current main-pane orange outline, and save/undo authority unchanged.
- 21 deterministic headless assertions with actual HLT slice and merge builder procedures: separated replacements/insertions, both orders, multiline reference payload, no-newline boundary, whole-left path, actual highlight and refusal. Native GUI not tested; full matrix pending.
- Replaced previously inert HLT-mode ReCenter control with explicit **Locate HLT**; uses exact current selected material in the lower rendered pane and explains when no proven marker is available without changing edits. Navigation to another upper diff clears old lower flash (no stale cue). Plain-mode ReCenter unchanged. 25 geometry/guard/Locate assertions and 21 actual dock lifecycle/control assertions passed headlessly.

### Native passive-reference insertion bounded digest performance
- Initial merged-output Locate release candidate web1037 passed and 87/89 native core groups passed; two unchanged CLI reference insertion tests failed both initially and on an exact fresh isolated retry under resource slowdown. Test-only timing diagnostics (no payload or secret logs) showed a single protected insert made 34 fixed SHA helper calls taking 13.591s plus three canonical helper calls taking 1.288s, overall 16.598s exceeded the existing 15s client deadline.
- Exact-byte memoization is strictly scoped to one trusted synchronous reference adapter/controller operation, cleared in finally. Actual live source and protected captures still read and check original bytes/identities on every verification; only an identical binary byte-key digest can reuse a previous verified result. Every cache miss uses the original fixed Node SHA helper, and even cache hits check fixed helper availability/observed identity and Node command; missing/change/error invalidates scope. Bounded small entries, no persistent/revision/path cache, no new remote or Save grant, no timeout relaxed.
- Both formerly failing actual Node/Tcl link-only CLI suites passed in isolated optimization tests with unchanged deadlines (68 and 59 assertions), scoped SHA known-answer/binary/cache/invalid helper proof 13 and existing fixed canonical preflight24 passed. Combine with HLTdiff exact selection location after independent focused regression verification and then complete exact release audit.
- Combined focused exact isolated root: all 12 selected native/headless groups passed (including both previously failed actual link-only Node/Tcl CLI suites with unchanged deadlines, scope/preflight, local controller, current-name Save, HLT scroll/canonical/dock/orange/exact selected material and reference review). Whole exact independent matrix now required before certification.


### Exact verified parent and direct visual pick
- Parent f8bc866: full independent cloud actual 1,037 web across 13 exact registered shards, 91/91 supported core groups, zero failures/blocks; 16 separate optional prerequisites blocked. Both prior link-only tests passed with unchanged deadlines, full package/receipt and extracted AI kit audit complete.
- Explicit one-shot **Pick change** in the faithful rich-layout review: freshly painted trusted clipped geometry only, exact current visible filtered markers, explicit overlap choice with no guessed counterpart. Clicking outside a marker does not select; Escape/navigation/filter cancel. Normal note/ref clicks and read-only source/companion behavior unchanged. Focused geometry and actual pair DOM model passed; native browser smoke extended, not claimed passed. New exact full gate pending.


### Coherent next release: literal notes, raw merge history and standalone imports
- Rich layout: 240-character inherited semantic summary no longer masquerades as full note detail. Strict canonical base64 and exact UTF-8, bounded literal display (8192 per note, 256 KiB per tree), explicit complete/excerpt/unavailable/label status, separate exact paired old/new text. All real 24 k-d tree note bodies exactly preserved, no guessed counterpart, no script or file operations.
- Native HLTdiff: bounded raw Text Undo/Redo local to current review generation, resets on actual automatic replacement, rich-to-raw sync and new review; no-op retains history. Failed reset disables Undo, failed disable invalidates review readiness. Clear Rich->Raw and Raw->Rich controls preserve existing draft confirmations, projection and commit guards. Physical native Tk smoke added.
- Portable standalone editor: one active attachment import (removed duplicate stale implementation); exact shared deferred leases, mutation observer epoch and original range/source-binding snapshot, same-byte edit/undo and stale file reads refuse. SVG and attachment insert source-neutral after original selected code, never delete it or follow newer caret; detached clone, reparse and postprojection proofs. Audio/video recording now guards permission/start/read by original document action, stops stream tracks before encoding and retains stale/failed recordings locally with deliberate download/discard. No automatic recovery download or remote grant; other delayed operations remain separate. Existing local command palette and deliberate source imports unchanged. Native parity smoke added.
- Combined full gate required; all focused prototypes passed, native desktop results pending.
- Exact verified parent ced3908 now passed 1,041 web across 13 exact sequential registration shards and 91/91 supported core groups, no failures; 16 separate optional prerequisite blocks. Complete exact source package and actual client kit verified. The new combined candidate has 1,055 registered web cases across 14 shards; focused 71 web and 366 HLT assertions passed, including subsequent late-recording-event owner fence regression. Full exact test gate required.

- Candidate 4d05120 full actual registered web execution reported 1,053/1,055 passes and two obsolete assertion failures: the older literal note renderer test expected the old unlabeled short preview, and the older standalone media test asserted the previous unsafe inline insertion spelling. Native matrix was intentionally stopped after 16 passing supported non-web groups (web group failed), no release certification. Revised tests require explicit short-preview status and verified captured-target, collapsed, detached/reparse projection and source-neutral insertion; existing actual behavioral guards remain. Fresh exact full verification required.

### Native local image proof performance
- Actual prior scalar local-only v2 image undo diagnostic: 330 fixed SHA calls, only three distinct exact <=84-byte inputs in this fixture, SHA time 243864ms of 322837ms. Scoped candidate same 330 calls and three exact identities, SHA25618ms of 121749ms (89.5% SHA-time reduction and 62.3% overall in this cloud run; not physical Windows certification or universal benchmark).
- Use existing bounded exact-byte SHA scope within actual trusted synchronous local image transaction, one-shot undo binding/operation, and outer fixed application controller operation. All live source/identity/ownership/overview/pixel/sidecar checks remain, same fixed Node helper and observed helper binding, no grant/deadline/cache over persistent revision or file path. Scope finally clears on success, early/clean refusal, uncertainty, stale/consumed undo and local controller fault. No native remote activation; actual no-event-pump controller proof retained.
- Focused actual digest13, native transaction13, undo18 (profile), controller13 passed, no remote grant. Exact user-delivered parent 5f91c7c full 1055 web/91 core passed. New full exact gate pending.


### Visual overview and exact standalone clipboard
- Faithful rich comparison now has narrow outer change overview rails (including four-pane output comparison). Actual measured document geometry only, viewport band, current orange, exact marker selection or explicit overlapping-bucket choice. No invented matching, no host action or writes. Actual focused model and navigation tests preserve existing correspondence geometry. Physical browser pending.
- Standalone multi-cursor clipboard binds captured original cursor objects/ranges/source binding to exact mutation epoch, including byte-identical edit/undo and expired read. Plain text is literal text nodes and logical breaks, including angle brackets, whitespace-only and tabs; detached additive source proof before mutation and exact postprojection after. Read denied fallback to permitted plain clipboard. Existing rich paste behavior retained, hydrate pasted fragment only. Line-wise commands now operate on logical source lines, not wrapped visual lines; structured/enriched/cursor editors refuse before clipboard read rather than flatten content or mutate labels. Special segment trim preserved; ordinary rich copy/paste unaffected. New model and optional physical browser probes; no native browser result yet.
- Exact parent 35ab06f fully verified 1,055 web /91 supported core, zero failures/blocks; 16 optional native prerequisites blocked. Actual four native local image transaction/undo/controller groups measured 740.057s down to247.061s under these cloud gates. Current combined 1063 web registration and111 focused actual tests passed, full exact gate required.


### Ordinary clipboard safety and concise AI handoff
- Standalone whole-editor Copy now uses same dual exact source/rich HTML proof, confirmed synchronous copy event and restores exact prior selection/direction/focus/scroll; no accidental select-all replacement. Changed editor keeps newer selection; truthful failure if copy not confirmed. Ordinary Ctrl+C unchanged.
- Native standalone paste hydration now only after matching trusted insertFromPaste input on same document/source binding, previous IDs/content protected and only new controls initialized; cleanup timer cannot mutate later docs. Actual native browser paste remains a Windows smoke rather than a cloud-headless claim.
- Concise Spectral AI Quickstart supplements full guide: local opt-in, token only in local environment, exact hello/capabilities/indexed note/current-name Save, source neutrality check and safe uncertain response handling, separate local source proposal. Protocol wire version unchanged (additive revision 3 docs reconciled). Three new JSON requests schema validated; protocol manifest and independently assembled/extracted 68-file typed client kit actual Node/Tcl interoperability/replay/no grant audited.

### Faithful rich review linked-scroll stability
- Capture scroll events still repaint exact overlays/overview; nested overflow/diagram scrolling invalidates geometry anchors but does not move the other pane, and unchanged vertical root coordinates (e.g. horizontal-only scroll) do not trigger linked scroll. Subsequent true vertical document motion uses measured current anchors.
- Programmatic peer scroll fence now binds actual post-assignment position, including browser snapping/rounding/refusal, and does not recreate a consumed expectation. An independent user's later motion still links. Link checkbox resynchronizes position bookkeeping without forcing a jump; the orange selected outline, exact markers and source/review authority remain unchanged.
- Actual model regression originally reproduced wrong peer movement on inherited capture events. New tests cover horizontal/nested events, actual root scroll, post-assignment snapping/no-op, initial selection, relink and nested geometry change. Native physical browser/Windows validation pending.

### Find changes in the visually faithful review
- The read-only visual diff and merge panes now have a literal case-insensitive **Find** field, composing with Code/Enrichments/Formatting/Unpaired filters and source-ordered change navigation. It searches bounded displayed change labels, validated note/reference preview text and bounded code hunk text/context, never hidden markup or omitted content. Counts describe the actual matching displayed stops; empty results clear navigation, not source or merge choices. Escape clears the query, and a deliberate exact Locate action reveals hidden verified stops by resetting filters/search.
- No regex, author HTML execution, guessed correspondence, source edits, or grant. Search fields are bounded and passive, status explicitly reports preview-only scope/omitted stops. Actual model tests and native optional driver included.

### HLTdiff native Find match-span correctness
- Find now uses the actual Tk Text `search -count` span with the same case, exact/regexp and direction settings. No second regexp on a single-line substring; this prevents incorrect or failed case-insensitive/multiline selection, including valid zero-length matches. Empty query and malformed regexp do not modify selection or source. History binds the exact query/options/pane, starts at the correct document end, respects a changed cursor and reverses direction in place.
- Actual headless Text model verifies match length, wrap/repeat starting position, pane change, literal dash, zero-length, malformed/no-result preservation; new native optional Tk fixture verifies actual native selection and source bytes, not physically run in this cloud environment.

### Native Spectral rich search formatting uses exact Text spans
- The native editor's search-to-format action no longer re-runs regexp against a single-line substring after Tk reports a match. It uses the actual `search -count` extent, with the original case/exact/regexp settings, for both context checks and rich tag updates. Multiline matches therefore paint their actual span; zero-width matches advance without painting or erasing unrelated existing rich tags. A clamped index terminates cleanly.
- Invalid regular expressions are rejected before tag configuration or Remove Previous, and numeric-looking search strings are compared as literal strings. The formatting pass no longer services arbitrary UI events mid-loop; it returns to the event loop after formatting completes. This does not change the separate annotate-with-note, replace, or popup search commands.
- An actual shipped-procedure headless Text model and optional physical Tk Text test cover the span, leading dash, context rejection, zero-width progression, invalid regex preservation, link tags and source text. Native GUI validation is still separate.

### Native search arrow navigation follows current text, not stale cached rows
- The native highlighter's Up/Ctrl+Up and Ctrl+Down navigation now searches the current Text document using the exact current literal/regexp, case and context settings. It uses native index comparison across lines (not decimal comparisons of line.column strings), advances past zero-width matches and wraps across actual valid matches, with selected-range matches fully contained.
- Arrow navigation moves the insertion caret and viewport, with a status location; it does not call the formatting action, create results windows, modify rich tags or selection, make undo entries, or reinterpret old cached positions after a document edit/open. Enter/Down remain the explicit rich-formatting operation. Existing separate annotation/search/replace actions are unchanged.
- Actual shipped-procedure headless model and an optional actual Tk Text fixture cover changed documents/options, wrap, numeric line ordering, multiline contexts, zero-width, selected ranges and no-match/malformed-pattern preservation. Native GUI is not certified on cloud.

### Native highlighter search-result source binding
- Highlighter and multi-search result windows retain local proof of the original editor instance/open generation, filename, exact text and indexed embedded image/window inventory, plus every actual emitted row and span. A changed source or glyph position, a different/same-file reopened document, or an altered/ambiguous row cannot select or insert notes at stale coordinates. The old results remain readable/copyable/filterable; filtered windows inherit rather than renew the original proof. Unrelated external-tool result windows keep their existing workflow.
- Select Locations uses exact matched spans, Select Lines uses the covered source lines. Bound note insertion prevalidates every row, then inserts from descending native positions without dispatching nested UI events or guessing offsets. It reports partial failure and old result locations become stale after note insertion. Multi-search rechecks the binding after color dialogs, before sorting/creating targets and following symbolic links. Sorting uses recorded positions/query; extra symbolic-summary text or malformed rows must be filtered to intact result rows before bulk actions.
- Proof memory is bounded; oversized results remain readable rather than authorizing unknown coordinates. Genuine local note insertion and the plain compiler-visible source remain separate. Actual shipped callbacks are covered by a headless model, with optional real Tk Text fixture; full desktop verification remains pending.

### Visual review Find explains its matches
- The selected matching change shows a small evidence panel naming the exact displayed field (code preview, side-specific note/reference or label) and up to three bounded literal excerpts. Text is inert and original, not author HTML; lowercase expansion maps to whole Unicode code points, and any unprovable excerpt falls back to the truthful field label. No hidden or omitted payloads searched and no new correspondence, source changes, or merge authority.
- Enter and Shift+Enter in the Find input cycle only the currently filtered matching changes with wrap, retaining query, category and focus; IME composition and modified shortcuts are not intercepted. Escape clears as before. No-match and empty-query hide stale evidence. Exact Locate still reveals a verified hidden stop.
- Actual rendered-pair model includes side-specific evidence, long Unicode note excerpts, literal angle brackets, filter wrapping, repeated and empty/invalid-result navigation. Physical browser/Windows smoke remains separate.

### VS Code executable rich diff / three-way merge showcase
- The active extension now bundles a deterministic real three-branch retry-delay project with exact ordinary JavaScript plus rich HTML companions, source-neutral SVG diagrams and competing/independent explanatory notes. The actual source + note merge has one conflict in each layer and nine checked resolution combinations, with independent code and rich changes retained and faithful lower merged preview verified.
- Launch `launch_spectral_vscode_diff.bat` or `launch_spectral_vscode_3way.bat` in the extension folder: fixed bundled workspace, isolated VS Code profile, exact saved inputs, existing source-aligned and rich review panels, no pickers and no automatic writes. The contributed Showcase palette command supplies a manual fallback; launch only auto-opens on explicit local mode + exact demo workspace + trust. Normal external workspaces are unaffected. Windows launch physical smoke remains outstanding.

### Direct standalone HTML diff and third showcase launcher
- **Spectral Web: Compare Two Standalone HTML Files** selects two local saved Spectral HTML documents, without requiring any independent source files. The read-only faithful view derives each logical source projection from its verified editor div, labels that limited authority and embedded metadata agreement/disagreement, rejects malformed/ambiguous boundaries, and never executes original shell scripts or writes a source file. Metadata disagreement is visible for legacy walkthroughs; invalid metadata is refused. Exact selected HTML snapshots and dirty/open state guard review freshness.
- The bundled showcase now includes two metadata-free standalone HTML exports and `launch_spectral_vscode_html_diff.bat` in addition to the two-way source/HTML-pair and three-way merge launches. All three open exact bundled files with no picker, through actual host review code, verified nine source/note choices and no original writes.

### Source-safe regex cursor placement and authored-marker preservation
- Both browser editors now share a bounded exact visible-source cursor-search planner: rich media/control descendants and temporary markers do not supply cursor anchors, logical BR/block/table projection is checked against the source-only clone, match starts map to actual editable Text nodes (including formatting-split source), Unicode scalar boundaries are protected, and zero-width matches advance instead of hanging. Invalid/no-hit/ambiguous-only or over-budget searches preserve existing cursors. The actual Find/Replace dialog stays open when no cursor can safely be placed.
- Cursor installation prevalidates the source anchors, stages new transient markers from the end backwards, verifies the unchanged source projection, and only then removes prior owned transient cursors. Failed staging removes only its own new markers; existing cursors and authored rich media remain. No whole-editor normalization or flattening is required.
- The shared transient cleanup used by rich save/clipboard/export and cursor/line-marker clearing now respects rich-atom boundaries. An authored SVG or note with a .cursor, .cursor-marker, or .line-number class (on the atom or its descendants) is not an editor marker to erase. Plain source projection still excludes the rich atom. This stage does not change semantic diff's canonical marker classification inside rich atoms; revisit that separately.
- Six actual model tests and focused source-clipboard, normalization and standalone save/open suites passed; native browser cases added for standalone and VS Code, physical execution pending. This is a separate candidate from the delivered showcase build until full verification.

### HTML-first opening, numeric source-merge safety and authored rich-atom fidelity
- The previously delivered HTML-first archive passed exact segmented coverage: all 1092 web cases (14 shards) and all 94 remaining supported Linux groups, with 19 separately blocked native prerequisites. This is not an uninterrupted invocation; exact reconstructed archive bytes were verified and actual shard/group receipts retained.
- An unmarked HTML file with a generic editor ID now presents a native choice: open HTML markup as source or explicitly open standalone Spectral HTML. Marker text in an ordinary comment or script does not establish rich-source authority. Cancel or a changed file leaves both files untouched, malformed declared metadata is refused, and no backing file is created until explicit rich Save.
- The read-only and interactive source merge planners use the same conservative numeric hunk rule. Distinct edits to one numeric-looking base span become one coherent full-value branch choice, rather than silently synthesizing a number neither branch supplied or losing part of a split insert/delete edit. One-sided numbers and separate literals remain independent; the rule is textual, not a programming-language parser.
- Authored SVG/note material whose own or descendant classes happen to equal cursor, cursor-marker, or line-number survives semantic inventory/hash and the inert faithful visual tree. Real editor transients outside these atoms are still ignored. Labels inside rich atoms are not compiler-visible source or source navigation text.
- Focused evidence before integration: numeric 117 tests (including generated replay); HTML mode choice 117 tests; semantic/fidelity/merge 141 tests; six regex cursor tests plus focused source/clipboard/standalone regressions. Full exact matrix of the integrated candidate is required before release certification; native GUI smoke remains separate.

### Visible note popups in faithful rich diff and merge
- Jayanta's Windows test confirmed the original note content was present but hidden below the large rich preview panes; the Compare selected notes button used that same lower panel. Both direct note clicks and the toolbar now use a fixed, scrollable trusted-parent popup visible within the current webview viewport.
- Clicking any rendered note, including an unchanged one, shows the bounded literal body and, only for a unique verified rendered match, the opposite note in a labelled side-by-side card. Ambiguous/unpaired notes remain one-sided. Selected note comparison uses the same popup. Branch review and ancestor/merged-output share a single popup per document; opening another clears the prior content.
- Close and Escape dismiss and restore focus without scrolling the document, selection/navigation and pick-mode behaviour remain separate. Popup uses literal text only; no author markup, eval, source change, file write, or new host authority. Existing reference detail uses the same inert display.
- Focused actual renderer tests exercise unchanged direct notes, paired and unpaired detail, no pane movement, focus restoration, two merge rows, and disposal. Optional native browser smoke now checks viewport geometry, direct click and Escape; Chromium executable unavailable in this cloud. Windows GUI verification remains separate.

### Preserve native HLT-export annotation captions in faithful rich review
- Actual Tcl HTML media exporter produces empty rich note/attachment controls with CSS pseudo-content from data-spectral-label (e.g. § 1, † 2, ► 1). The fidelity sanitizer previously removed that attribute while keeping the stylesheet, so embedded and copied-export notes/attachments appeared empty despite correct original aria-labels.
- Host and independent typed child renderer now allow only the bounded inert literal label on recognized HTML note/attachment buttons or attachment links; ordinary source elements, other data attributes, payload bytes, navigation paths, and handlers are still refused. A fixed low-specificity pseudo-content rule is inserted before verified author CSS so the empty controls remain labelled even when an unsafe stylesheet is omitted. No inserted text nodes, compiler-source projection change, active HTML, external loads, or authority.
- Focused exact renderer and forged-model tests plus actual Tcl exporter verified all six native labels in both embedded and copied exports, zero active payload attributes, exact source projection. Optional native browser smoke checks computed pseudo-content with safe original CSS and fallback; real Chromium/Windows verification remains separate.
- The actual cross-runtime Tcl-export → standalone logical-source → typed rich-frame regression is now a registered supported core group (embedded and copied export modes), so label/payload interoperability cannot silently regress in later passes.

### Native formatted note fidelity: bounded TSV table and exact literal toggle
- Actual native HLT HTML exporter carries data-spectral-format text/html/tsv and uses a tabular TSV viewer. Previously the faithful diff popup only showed the TSV source as a literal preformatted note. The verified parent now preserves only the explicit known format alongside the exact bounded literal note body; the child frame never receives the format attribute or executable payload.
- Complete TSV notes use literal text cells, native CRLF/CR/LF row and tab-column semantics including trailing empty rows/cells, with hard limits of 256 rows, 64 columns, and 1024 cells. No header guess, formula evaluation, author HTML or new host/file authority. The Show literal TSV / Show table toggle preserves exact original text including tabs and line endings. Excerpts/over-limit notes stay literal with explicit notice. HTML note markup remains inert and clearly labelled.
- Actual Tcl exporter-to-typed-frame test now checks exact declared format and payload bytes. Focused popup tests verify paired TSV versus HTML, empty cells, literal script-shaped text, toggle, dismissal and over-limit/excerpt fallback. Optional native browser test verifies actual rendered cells and toggle; physical GUI remains separate.

### Large-source rich editing performance (actual user-provided C++ units)
- Jayanta supplied three source units totalling 102,429 lines and 4,683,489 bytes, and reported sluggish VS Code editing. Kept these inputs private and read-only outside source release archives. An actual 22-character insertion in the source projection formerly took 3.3–5.4 s (SmBrep), 2.4–3.3 s (SmSurface), and 2.0–2.1 s (SmCurve) in interleaved cloud host benchmarks; reconciliation allocated large per-character JS object maps and native synchronization replaced the entire document.
- Rich-edit reconciliation now uses compact typed-array origins with exactly the original projection rules and independent per-code-unit validation. Public object-based origins for other proof consumers remain unchanged. Source candidate bytes and ambiguity/refusal policies retain the previous exact replay checks. Interleaved results: 0.46–0.62 s, 0.34–0.39 s, and 0.28–0.87 s respectively. Candidate byte-for-byte equal to previous implementation; heap deltas now 17–23 MiB plus 12–17 MiB array buffers, previously 94–190 MiB heap in these runs (not peak memory). Native replacement sends exactly the changed 22 UTF-16 units, zero deletion rather than the whole 1.3–1.8M-unit buffer; exact replay and CRLF/scalar boundaries verified.
- Plain projection reads the same live DOM tree with an identity set of excluded nodes rather than cloning it; rich snapshot serialization avoids clone when no temporary markers or embedded video materialization are present. Rich/clipboard source neutrality and marker-preserving fallback maintained; standalone shared clipboard implementation kept identical. Headless tests prove clone-free paths and exact source/HTML, not physical GUI latency.
- Added optional read-only benchmark command (test/benchmark-large-source.cjs) for actual local files, no source printing or writes. New property tests compare compact origins to reference for 4096 generated strings, exact minimal replacement 2048 cases and CRLF/Unicode seams, megabyte lossy source, actual native host patch range, and live source/serialization no-clone proofs. Targeted source/clipboard/cursor/reconciliation tests pass; native Windows performance and complete integrated matrix pending.

### Large-source double-click and regex highlighting
- User reported highlighting unusably slow on SmSurface.cpp. Both persistent highlighting paths now take a bulk route for at least 4,096 visited nodes or 256 matched pieces: cached toolbar styles, text-only splits in descending order instead of per-hit general Range extraction, no whole-editor style-dependent normalization. Small-document behavior and manual Normalize remain unchanged; SVG styling uses its existing path. No ancestor reparse or source modification.
- Listed results retain every hit but construct only 200 rows per page; exact span endpoints are retained, not live DOM Ranges. Result navigation constructs and checks a range on demand. Previous/Next have absolute result numbers and total counts, and detached/stale results refuse selection.
- Actual SmSurface.cpp read-only model: 35,386 line slots including the trailing empty line, 1,626,281 characters. A whole-word double-click or regex for if records 2,643 hits, one toolbar-style read, zero immediate DOM Ranges and zero global normalizations; all 2,643 listed, 200 rows instantiated at once. Model verifies exact pre/post source projection; no claim of Windows UI timing. Optional browser smoke exercises persistent highlights, page navigation and click selection.

### Compact rich-review source boundary inventory
- The large-source rich-review inspector allocated two per-code-unit object origin maps even when inspecting a verified pair with identical normalized source. It now uses the same exact independently checked compact typed origin mapping already introduced for source synchronization. The source/renderer bounds, scalar and physical byte coordinates, ambiguity/refusal, inventory identity, hashes, metadata checks, and analysis limits remain unchanged.
- Read-only private actual-source benchmark generates a synthetic inert note and highlighted line every 257 lines: 276/218/306 rich objects on SmSurface/SmCurve/SmBrep respectively. Two interleaved isolated-process timings per version (not GUI): 2966–3613 ms to 776–1147 ms; 1741–1742 ms to 701–872 ms; 2333–3330 ms to 1145–1148 ms. Every complete inspector result JSON hash matches the reference exactly across all six pairs. Heap delta from 235–308 MiB to 29–41 MiB plus 26–38 MiB array-buffer delta (not peak or RSS).
- New regressions compare every note boundary with the independent original object map across 96 mixed Unicode/hidden-whitespace/CRLF cases, and verify deterministic inventories in a megabyte source with 66,000 lines. Optional local benchmark prints counts and hashes only. Actual Windows rich-review UI latency remains unverified.

### Plain-to-rich reconciliation input parse reuse
- Large flat companion reconciliation previously parsed the same entire HTML for multi-section, wrapper, append and ordinary fallback probes. It now streams scanner tokens into one shared immutable input-unit parse, with the original token array wrapper retained for structural callers. A trailing implicit final block adjustment returns a nonmutating slice; recursive inner layout and independent generated output projection checks are unchanged. No expanded anchor authority, no source/HTML writes.
- Two interleaved separate-process runs on each private actual 1–2MB C++ source with one synthetic note per 257 lines and an interior source-only inserted comment: SmSurface reference 1205–1480 ms → candidate 733–902 ms; SmCurve 736–767 → 429–457 ms; SmBrep 1227–1654 → 578–590 ms. Every complete resulting HTML/conflict record/retention count hash matches the old implementation; exact candidate source projection verified. Ambiguous duplicate contexts remain explicitly unresolved (10/17/7), not silently reassigned. Host reconciliation benchmark, not Windows end-to-end rendering.
- Added large flat 35,000-line deterministic reconciliation, malformed/projection refusal, implicit block/wrapper/append regression cases. Optional read-only benchmark script generates a synthetic companion and edit in memory, reports counts, hashes and timings only.

### Verified native line identity on large source units
- Original native whole-line plan was capped at 20,000 lines, excluding the supplied 28k–39k line examples despite their fitting the 2 MiB source limit. Raised only that independent count ceiling to 50,000, stop allocation early on newline-dense inputs, and retain the 2 MiB source, 2-million placement work, event/change/run, exact range replay, whole-line, scalar/CRLF, and inventory proof limits. Large source without exact versioned native evidence still uses ordinary conservative text reconciliation. Touched, deleted, ambiguous, or context-drifted rich anchors still require review.
- Native proof now queries exact compact typed projection origins at annotation endpoints with binary search rather than constructing a second per-character object/Map inventory. The ordinary fallback parse is lazy when native verification succeeds; output still independently inspected and the source/HTML proof is unchanged.
- Actual private read-only synthetic interior whole-line insertion, notes embedded only at visible exact character boundaries. Previous 20k limit forced textual fallback: SmSurface 92/101 retained, 9 unresolved; SmCurve 72/84, 12 unresolved; SmBrep 105/111, 6 unresolved. New exact native replay and complete independent identity verification retain all 101/84/111 notes, zero unresolved across these cases, exact intended source. This is a fidelity improvement, **not a faster refresh than the old unresolved fallback**: measured old host 1222–1240 / 686–917 / 1259–1943 ms, new verified proof 4261–5011 / 3129–3287 / 3816–4195 ms. Lazy ordinary parse reduced earlier prototype cost. Native Windows responsiveness remains separate. Do not guess ambiguous duplicate notes or claim actual user HTML (the companion and edit were synthetic).
- New 35k repeated-line test proves exact original duplicate placement and deleted annotation refusal; explicit 50k/work ceilings verified. Optional read-only host benchmark prints counts, verified status and digest only.

### Profile-guided exact byte-coordinate scan
- CPU profile of 1.6 MB exact native-line proof found compact origin maps, coordinate scan and repeated projection among the largest costs. The UTF-8/raw-line coordinate map now makes one numeric UTF-16 scan, preserving exact byte offsets including CRLF interiors, lone-surrogate replacement widths, and invalid pair-interior offsets; no per-scalar Buffer.byteLength calls or second line scan. One immutable authoritative projection reused; exactly identical raw and authoritative text share verified origin arrays. Native proof uses the already independently verified projection as the checked expected input.
- 4,096 randomized byte+line maps compared against independent Node Buffer scalar and CRLF regex reference, including malformed surrogate sequences. Four interleaved direct scans per version on each private actual file: SmSurface old 181–243 ms → 39–48 ms, SmCurve 159–186 → 24–197 ms (one noisy outlier), SmBrep 198–268 → 41–58 ms; full map hashes identical. Whole native proof interleaved host times remain noisy, SmSurface 3476–7572 → 3519–4339 ms, SmCurve 2679–3901 → 2382–3866 ms, SmBrep 6446–7243 → 4184–5234 ms. Exact whole result hashes and all 296 annotation identity proofs unchanged. No actual Windows UI timing.
- No source/HTML edits or expanded scope. User source fixtures excluded. Keep native proof latency and the fidelity tradeoff distinct from the earlier cheap textual fallback.

### Portable standalone bulk highlighting parity
- The standalone browser's legacy regex scanner compared each hit against every text record; its reverse sort used record-object lookup on a node (always -1), and unadvanced zero-width matches could hang. A monotone ordered intersection sweep now returns exact nonempty pieces, reversed for stable offsets; invalid regex and zero-width matches safely terminate. For clean large HTML text matches, direct persistent span splitting avoids per-hit general Ranges and full DOM normalization. Clearing old single-text-range highlights only checks containing ancestors in prior outer-first HTML/SVG order, preserving general multi-node clearing elsewhere. Detached/unavailable pieces are reported, never guessed.
- Result display uses bounded snippets in the same search stream and creates rows via a fragment only for applied highlights, retains all result IDs (not yet paged in standalone). Source-neutral controls, transient marks, nonvisual SVG metadata, script/style/foreignObject are protected; actual SVG text labels search independently, reverse application preserves prefix nodes for multiple matches, one result anchor per multi-piece SVG hit.
- Real private C++ file word-if planner benchmark: SmSurface 2,643 matches / 80,392,131 former intersection checks, reference666–823ms →16–20ms; SmCurve 2,197 /54,301,052 checks,356–389→4–8ms; SmBrep 2,891 /97,683,999 checks,545–743→6–7ms. Complete piece plan digest exactly equal to naive reference for each. These measure pure matching/placement planning, not native browser DOM or actual extension/UI timing.
- Focused actual standalone function-body DOM model tests cover 512 random old-vs-new plans, ancestor-only clearing order, 9,600 bulk spans, 8,600 listed exact result anchors, source-neutral note crossing, protected controls, repeated SVG/cross-node labels with unique anchor, small behavior and invalid/zero-width termination. Optional native browser smoke added; no native claim.

### Standalone search-result pages and exact navigation leases
- Standalone highlight listings now retain all result records but instantiate 200 rows at a time, Previous/Next and absolute counts. Explicit Show all restores full-list Find/copy/read-aloud, Page view restores the previous page. Pager lives outside listing content; page changes stop speech, reapply existing popup Find to the visible page, and reset scroll. Note search can replace the same listing, releasing the prior result session and controls; stale callbacks cannot repopulate it.
- Each successful result binds to its original exact span/tspan and literal displayed anchor text; click checks session, current editor, node membership, id and text, navigates using the actual element rather than ID lookup/delayed global scroll. Weak references when supported avoid retaining old DOM through result records. Detached/reused/renamed/changed elements refuse navigation and ask to rerun. SVG multi-piece result still targets the first actual piece with one anchor.
- Actual standalone function-body model shows 8,600 persistent matches and all retained rows (200 rendered on each page; explicit Show all 8,600), exact page selection, stale click/refused navigation, disposed session/old pager suppression, and unchanged source. Existing small listings preserved, no global normalization for listed anchors. Optional native smoke covers large results, page toggles, select and note-search reuse; native browser still unavailable. User source exact and no external data.

## 31 Dec — Native HLT merge material row indexing

Repeated material extraction for many HLT merge choices and exact rendered
choice location scanned the same complete long T token for every slice.
Both entry points now retain at most two exact-value row tables only within
the synchronous operation. Eligibility is 4,096–2,097,152 Tcl characters and
at most 100,000 newline transitions per table; other values retain the
original scan. No cached data crosses a review/operation, and all raw,
native-clean, side-draft, dependency and precommit guards are unchanged.
The same exact text and final row number are required, including CRLF,
blank lines, literal NUL, Unicode and missing final newline.

Focused actual-procedure headless model: 589 assertions (564 new, including
512 deterministic random oracle comparisons and a 35,385-row-per-side
128-hunk actual merge builder/verified later location test); old and new
full serialized material equal, including style transitions. Informational
Linux headless builder measurement 10,883.7 ms versus 215.3 ms (new timing
also includes model refresh). Metadata 139 and semantic view 152 assertions
pass. This does not measure native Tk rendering or certify Windows.

## 31 Dec — Linear native HLT merge geometry projection

After indexing long text tokens, the exact geometry comparator still copied
the entire accumulated text prefix for every adjacent styled text token.
A 35,000-token synthetic rich source exposed the quadratic behavior.
Material shape now accumulates pending text once, flushing at each occupied
atom; actual span/metadata tokens remain ignored just as before. Line advance
scans nonempty text and atoms directly, avoiding a second coalesced allocation;
strict independent exact raw/live geometry equality remains unchanged.

512 newly randomized complete shape/range/next-line comparisons against
the prior functions, odd token refusal, and 35,000 styled segments with
adjacent atom/empty-text boundaries passed (1,105 total assertions in
rendered choice location suite). Initial exact synthetic shape timing
3,059.4 ms to 5.6 ms, informational Linux headless computation only.

## 31 Dec — Native search formatting viewport and result batches

The native rich highlighter moved the editor viewport and updated status
widgets for every positive hit, even though the synchronous operation
dispatches no nested events. It now moves once to the same final hit (or
existing final selected location) and inserts identical-tag result rows in
bounded batches of up to 128 rows or 65,536 characters (a single originally
oversize row is not truncated). Every original exact row/span remains
individually bound, and pending completed rows are flushed on scan error;
an insertion error is not retried. Search mode, exact Tk match length,
persistent formatting and protected links, selection limits and source/glyph
snapshot validation are unchanged. No result count truncation.

Actual shipped before/after command in a 3,000-hit headless model gave
3,000 -> 1 viewport commands and 3,000 -> 24 result widget insertions,
identical literal result text + span CRC32 2583302792, all 3,000 highlights.
The headless model does not perform native layout; its timings are not
evidence of faster GUI. 57 format, 30 binding, 31 navigation assertions pass,
including exact final selected marker, no-match, partial error flush,
non-retry of failed insertion, all 3,000 bound rows and stale refusal.

## 31 Dec — Native double-click bounded rich highlighting

The main Tk double-click handler's actual whole-word highlighter now
applies persistent ranges in at most 128 pairs per native tag command
instead of one command per hit. Search still iterates overlapping literal
occurrences with original ASCII word boundary semantics, honoring case,
multiword and hyphenated modes. Tk's actual -count supplies the matched
index extent, zero/nonprogressing results refuse formatting, and no
source write, nested event processing or tag removal is introduced.
Partial scan failure flushes earlier accepted ranges; uncertain failing tag
batch is not retried, possible edit is marked dirty once and status reports
verified completed count rather than spurious successful-message errors.

Actual old/new headless 3,000-hit command: 3,000 -> 24 tag add calls,
identical 3,000 canonical ranges (CRC32 675892443). Informative model
1,634 ->1,441 ms; not native Tk layout or Windows timing.
37 new headless assertions registered in the core matrix, plus optional
actual Tk Text test (native display prerequisite separate). Other native
search suites 57+30+31 still pass.

## 31 Dec — Literal paired passive reference review

Native visual review previously exposed a single passive target on click,
with no selected-reference comparison or exact literal label evidence.
Canonical typed-link labels now travel only with verified host tree
records, and the existing trusted parent popup supports **Compare selected
references** / **Read selected reference**. Compare exact literal labels and
HTTPS or editor-ID targets, not navigable links. Strong unique rendered
pairing only; weak/duplicate/unpaired/mixed and legacy target-only evidence
does not fabricate a counterpart. Find covers canonical labels and complete
targets, with separate field evidence. The same shared popup remains
single-instance across branch/merged review and dismisses/restores focus.
No original file, source, merge choice, authority, URL/navigation changed.

Four new registered web tests (actual canonical tree and rendered DOM model)
cover modified target/label, malformed/unverified metadata, unchanged click,
weak/duplicated/mixed/one-sided evidence, Find and shared popup. Optional
native Chromium driver added (syntax checked; actual browser unavailable
in cloud). Prior note/TSV/navigation/passive-link tests retained.

## 31 Dec — Visual advisory capture evidence for notes and media

Bring the existing exact capture observations into the actual faithful review
popup rather than requiring the reader to leave it for the technical report.
Bounded host-derived closed states for note/SVG/PNG/WAV kinds, independent
source versus identity/payload, canonical media, local binding/neighbourhood,
shift and BOM ambiguity, plus small literal media label preview, no raw
declaration hashes/source/media. Standalone-derived logical text is explicitly
unverified for independent source/local checks even where logical text matches.
Missing declaration remains unknown, no correctness/authorship claim.

Note detail now includes context; changed media uses a read-only selected
capture-context popup and direct click on SVG/image (not audio playback).
Only strong unique same-kind rendered peer pairs; mixed/weak one-sided.
Technical review remains complete queue: no new visual change inferred just
for capture drift. Four new registered tests actual canonical note/SVG/PNG/WAV
capture, standalone uncertainty, inert selected/direct UI and audio click.
52 exact extracted focused tests; native display pending.

## 31 Dec — Separate faithful-view Capture review navigation

New/changed capture risk for exact strong same-kind matched records can be
visible even when the raw explanatory annotation is unchanged. Compare the
closed host evidence states (whole source, payload, canonical media, local
binding/neighbourhood, BOM/shift) from verified actual source-file pairs.
No new advisory for identical pre-existing risk, missing declarations,
standalone derived-only source, ambiguous or unpaired records. Keep a
separate Capture review filter/ordered stop list and independent cap
(1,000 with total/omitted count), amber dashed cues, advisory labels,
literal Find field evidence and shared capture popup. Default actual change
stop count and merge catalogue exact locate indices remain unchanged;
external locate cannot address advisory indexes. Not an authority to merge,
change source or judge explanation correctness.

Three new registered tests: exact same raw note/SVG with distant source
drift/local match; unchanged old risk/standalone refusal; independent
1002-advisory cap; actual VM filter/amber cue/Find, exact external locate
refusal and original navigation. 61 focused tests in actual extracted
modules (direct-pick, navigation, merge choices/actions, media context,
tree, standalone). Full native UI remains separate.

## 31 Dec — Explicit branch/output capture review in four-pane merge

A directional header keeps newly changed advisory counts (Left → Right,
Ancestor → verified merged result) separate from actual conflict progress;
displayed/omitted counts verified, unavailable output never fabricated as
zero. Local Review branch/merged output capture navigation opens the
respective row's advisory filter, clears prior row Find deliberately,
focuses/scrolls it, never sends a choice or export message; no authority
required for read-only navigation, stale/detached/pending actions refuse or
are superseded. Exact actual choice locate indexes remain separate.
Three new registered cases (directional counts, invalid/unavailable rows,
stale/disposed/superseded async requests, actual page wiring), earlier
actual paired renderer showCaptureReview test extended. Native optional
browser merge driver checks both zero counts in the actual render (syntax
only in cloud).

## 31 Dec — Portable standalone passive reference interoperability

The standalone HTML editor now embeds the exact shared canonical passive-link
parser in its generated no-network module bundle alongside source authority.
A delegated capture click handler inspects canonical imported reference
buttons as literal label and exact HTTPS/editor-ID target; no external/local
navigation, no markup mutation. Exact unique reference identity required;
ID target presence literal/ambiguous diagnostic, reserved malformed click
action suppressed, synthetic/modifier clicks no popup. This is not a general
sanitizer, new remote command grant or source change. Exact bound companion
export preserves canonical link bytes and independent VS Code typed record;
compiler-source projection stays exact.

Two new registered tests actual generated parser and delegated handler in
model; actual bound companion export to VS Code semantic inventory. Optional
native standalone browser fixture exercises actual canonical DOM, synthetic
click refusal, malformed reserved handler suppression and exact source/export
(syntax checked only; physical browser prerequisite unavailable).

## 31 Dec — Guarded local standalone passive reference insertion

Portable **+ Reference**, trusted human toolbar and submit only, fixed
literal label/HTTPS or #exact-editor-ID dialog. Original selection end
bound through existing deferred action epoch/range/snapshot lease;
no insertion inside rich atom/link/noneditable, no stale/replaced/reverted/
expired/current-source load conflict. Unique exact internal target and
cryptographically generated unused ID, exact shared canonical constructor.
Apply only a detached exact rich/source/reparse/inverse-proved preview;
live exact markup and compiler-source projection must match. If failure
remove owned new node, restore normal undo/redo on exact rollback; if
unrelated divergence remains keep recovery checkpoint and refuse success,
no speculative whole DOM restoration. One normal undo checkpoint, no
source write, remote grant or external/local navigation.

Three new registered actual procedure headless tests: original selected
source, exact canonical markup/undo, invalid/ambiguous/cancel/stale/expiry,
detached tamper, exact live inverse and uncertain unrelated preservation.
Optional actual standalone native DOM strict insert/source and both links
companion roundtrip, synthetic toolbar refusal (syntax checked only).

## 31 Dec — Exact passive reference identities across editors

Copied rich markup can contain arbitrary incoming or outgoing authored ID
dependencies. Do not automatically rename those IDs or guess which copy
is the original. Both web editors now use the same exact shared inspector
to distinguish missing, ambiguous, root/self-reserved targets and duplicate
reference identities. A copied-reference conflict gives a useful local
diagnostic; preserve the original and recreate an intended copy with a
new reference. VS Code reserved passive button capture stops synthetic,
modifier, consumed and malformed clicks before their authored handlers;
normal trusted unique internal targets keep local scrolling and HTTPS
still requires separate native confirmation. Standalone remains inspection
only. Native host verifies full DOM ID inventory (including opaque media
descendants and reserved editor root), not only semantic records, before
and after any external navigation consent. No source/markup rewrite, save,
remote capability or general imported HTML sanitizer is added.

Actual VS Code callback model test, standalone shared bundle/click model,
native host hidden SVG child/root collision regression, optional real DOM
duplicate/removal and root collision smoke (browser prerequisite pending).

## 31 Dec — Explicit same-document passive reference reuse

VS Code **Spectral Web: Reuse Passive Reference** and portable **+ Reference**
dialog's “Reuse a reference from this document” picker let the human choose
an existing canonical reference's literal label and target. Edit either field
if desired; insertion creates a fresh secure identity at the verified source
index (VS Code) or captured selection end (standalone). Generic rich copy/paste
is unchanged: arbitrary authored IDs may have inbound dependencies and must
not be silently remapped. Both pickers show exact eligible, omitted and
unavailable counts, cap displayed entries at 100, and refuse duplicate,
unverified, self/root, ambiguous or missing targets. Existing opaque/media ID
collisions still count. VS Code catalog is read-only, exact projection parsed
without semantic-hash/coordinate maps; revision binds the subsequent existing
guarded insert, and remote SIP grammar remains closed. Standalone catalogue
is bound to original one-shot DOM epoch/range/file lease; choosing a row only
prefills literal fields, never mutates the document or opens a target.
User can create a fresh ordinary reference even when none are reusable.

Three added registered tests: shared browser and parser catalog exact counts,
bounds, opaque/duplicate/self/root/missing refusals and source projection;
actual standalone reuse prefill, synthetic/cancel/stale and exact independent
insertion; actual VS Code adapter catalogue revision and independent source-
neutral reuse, denied remote enumeration. Existing host command tests now
exercise explicit reuse picker, cancellation and mid-picker listener refusal.
Native browser optional fixture checks actual DOM duplicate exclusion and
literal catalogue; native GUI remains separately unverified.

## 31 Dec — Native HLT passive reference reuse

Native **Insert passive reference** now includes an optional **Load existing
references** button and read-only picker. Loading is on-demand rather than
adding a sidecar scan to ordinary dialog open. The local controller captures
the existing protected native document at the dialog's exact revision,
verifies the strict bounded N-carrier inventory, rechecks all source/rich
material and authority, and returns only literal ID/label/kind/target
descriptors. No paths, attachment bytes, window commands, socket grants,
target opening or filesystem writes are exposed. Ordinary notes and
unreferenced recovery sidecars are not offered. Duplicate or malformed
existing carrier inventory refuses as a whole rather than inventing an
original; self/reserved-root literal targets are excluded. Native HLT
editor-ID targets are intentionally labelled literal, not resolved DOM
locations. A selected row rechecks the original revision and prefills
only label/kind/target, leaving the independently chosen source index and
affinity alone. The existing verified insertion commits a fresh ID and new
carrier; ordinary save and one-shot owned undo remain unchanged.

Actual local controller and menu/UI callback headless tests verify exact
descriptor-only catalogue, no source/rich mutation, stale revision/sidecar
and active transport refusal, duplicate identity refusal, literal entries
and bounded row selection, new independent canonical carrier, original
sidecar/source/HLT preservation, and undo only of the newest reference.
Optional physical native Tk dialog smoke exercises real combobox/load/select,
insert, and undo (syntax only in cloud). No SIP enumeration operation added.

## 31 Dec — Exact passive reference target location in rich visual reviews

The existing read-only reference detail popup now distinguishes literal HTTPS,
missing, duplicate, self/root, ambiguous reference identity, and a unique
target that has no independently rendered review record. Verified host
evidence counts relevant exact IDs across the *entire* original parsed tree,
even when a duplicate is hidden within an opaque SVG or omitted object.
A target becomes locatable only for a unique exact ID on a rendered typed
node with its exact semantic ordinal; no author-provided selector, raw
HTML or inferred counterpart. The trusted parent rechecks ordinal, ID,
same-frame connectedness, and actual geometry before locating it.

In either two-way diff or four-pane merge review, **Locate exact target in
this pane** closes the popup and places a separate blue dashed outline on
the corresponding target, without navigation of any URL, DOM href,
source change, merge choice, peer repositioning, diff stop/overview
membership or fabricated connector. A separately labelled Return control
(or Esc) restores the previous selected change and clears the target cue.
Hidden/unrendered/missing/ambiguous nodes do not get a location; even a
retired popup control cannot act on a newer one. Actual current diff
selection stays orange as before. Optional real browser fixture verifies
live scroll isolation, separate blue outline and return (not runnable in
the cloud without the browser prerequisite). Three focused registered
tests exercise full original-ID evidence, exact source/typed tree binding,
actual parent controller, stale/mismatched/no-geometry refusal and return.

## 31 Dec — Batched exact visual review geometry and overlay paint

Both two-way and four-pane rich review now index immutable source cues by
exact hunk (preserving first match), measure all current left/right source
ranges and rich nodes before any live overlay/overview DOM writes, clip
once against captured viewport metrics, and commit the detached changed
boxes in one replacement per pane. Grouped overview markers are also
replaced as one batch. A source hunk or rich ordinal repeated in multiple
stops is measured once per pane within that single synchronous paint.
No geometry is retained across frames; nested scroll, dynamic CSS,
load/resize and direct Pick remeasure live geometry. Existing global
2,000-visible-cue budget (current selection exempt), exact cue order,
overview positions, clipped edges, orange/blue target distinction, selected
connector, linked-scroll fence and direct pick semantics are preserved.

Independent actual old/new driver model benchmark (1,000 dense displayed
stops, five repaints per case) produced identical overlay/overview/status
fingerprints. For distinct stops, measured child geometries remain
2,000 while live overlay writes drop from 2,004 to 2; for repeated rich
ordinals, child geometry reads drop from 2,000 to 650 with the same write
reduction. Both panes' reads now precede all live overlay writes. The
benchmark is a synthetic headless DOM model, not native Chromium/Windows
latency. Two added registered cases check exact old sequential oracle,
budget/current exemption, fresh geometry after same-scroll nested change,
source cue first match and direct Pick against a changed position without
any intervening scroll/resize. Real Chromium parity remains an optional
prerequisite.

## 31 Dec — Immutable strong-peer and Find indexes in visual review

The visual review now lazily builds a one-time exact bidirectional index
when a rich counterpart is first needed. Count every strong row on both
ends, including duplicate identical rows and a malformed opposite endpoint;
only mutually unique exact host ordinals can pair. Weak rows do not become
strong. Selected notes now use the same strong/unique/rendered-peer
eligibility as direct note clicks, references and media; malformed or
ambiguous pair models cannot claim a paired note popup. No correspondence
is regenerated or inferred and no new source/merge grant. Code-only work
does not allocate this index.

Find precomputes immutable per-stop category masks, scans literal folded
preview fields once for a changed normalized query, reuses that exact
result across category switches and same-normalized queries, and derives
all independent counts and ordered visible indexes without redoing search.
Constant-time visible-index membership/position preserves exact navigation.
The jump dropdown is rebuilt only when its actual ordered rows change;
search fields/excerpts, case/Unicode semantics, unpaired/capture counts,
selection, exact Locate, pick, and merge-choice indices remain unchanged.

Same independent old/new headless driver benchmark: 30,000 host pair rows,
20 repaints and 10 reference popups; after one-time 90,000 pair property
reads, repeated reads drop from 1,200,060 and 600,030 respectively to zero.
1,000 actual changes plus 100 advisories, one literal query and six
category switches: literal query calls 8,104→4 after the initial scan,
identical counts/rows/active selection; reusable rows remain the same DOM
objects. Model timing is informational only, including a one-time index
build cost; no Windows/native latency claim. Three added actual registered
tests: 7,168 randomized old-oracle queries including invalid/duplicate
endpoints, large actual Find query/category/row behavior, selected/clicked
note refusal for weak or ambiguous strong endpoints.

## 31 Dec — Native HLTdiff verified selected-material range proof reuse

After the independent exact material-shape proof succeeds, HLTdiff may retain
one bounded snapshot of *all* selected hunk line spans for later explicit
Locate requests on the same verified automatic merged draft. Every lookup
still independently checks current raw text against both verified baselines,
current rendered serialization and clean state, original file/dependency
bindings, both live side drafts and current left line total. The exact key
includes both input paths/types and normalized directories, both captured
logical texts, exact current automatic raw and live rich serialization,
and every original hunk and selected merge choice. On a different or
failed snapshot, discard the proof and repeat the existing independent
selected-material reconstruction and raw/live shape comparison. Clearing
the review/destroying the dock or changing automatic choice data releases
the proof. Bounded to one snapshot, 4,096 hunks and 8 Mi characters of
exact source/raw/live material. Ordinary plain and path-independent HLT
text/style/embedded records are eligible; external path-bearing and unknown
HLT tokens still use the prior fresh proof. No save authority changes.

Actual headless test (35,385 rows per side, 128 mixed hunks): 12 exact
selected-material ranges are identical with fresh or reused proof; 3,852
actual slice calls reduced to zero on repeat while all 12 original/side/
live checks still run. Headless timing informational, not native Windows
latency. Dirty raw/rich, stale/edited side, changed source with same
apparent raw or new choice, and over-limit/external-token conditions
refuse or fall back; restoring after a refused proof requires reconstruction.

## 31 Dec — Large exact source locations in visual code review

A verified rendered pair can now use a separate, read-only source text
index for exact raw source modulo EOL normalization. The original parsed
and independently reconstructed typed-tree raw projections must agree,
with identical ordered, nonoverlapping decoded text-node ID/ranges and
literal contents. Each offset maps through exact CRLF origin accounting
and binary text endpoint lookup; the visual point cannot split a Unicode
scalar, split CRLF, clamp a structural separator or select a rich-only
atom. Explicit hidden/inline-hidden or noneditable descendant text is
not located. A read-only root does not hide its contents. A proven
visible glyph endpoint is not an insertion authorization, even next to
an opaque comment or rich atom. On a legacy lossy normalized projection,
the prior strict unique-origin planner remains bounded and separate;
inconsistent original/typed ranges cannot be located. SIP budgets,
mutation, save and source authority are unchanged.

Actual synthetic host comparisons in the same headless Node runtime:
10,000 rows (429,998 source bytes): exact code cue retained, linked
unchanged-line samples 31/250 → 250/250. 18,000 rows (773,998 bytes):
both exact code cues now placed, alignment unavailable → 254/254 exact
samples. 35,385 rows (1,521,553 bytes, 70,769 typed nodes): both cues
placed, alignment unavailable → 255/255 exact samples. Independent
line/content oracle checks each mapped endpoint. Host preparation
timing is informational (smaller prior run 1,998 ms → 550 ms; larger
runs compute new previously unavailable evidence). No native VS Code
webview responsiveness or density beyond current render budgets claimed.
Tests include supplementary Unicode, CRLF, entities, formatting,
rich-only buttons, opaque comments, explicit hidden text, structural
separator gaps, legacy normalized origin, stale companion refusal,
large units and the real k-d tree. No new source editing permissions.

## 31 Dec — Bounded linked-scroll geometry for dense rich comparisons

The linked-scroll interpolator now prepares one immutable pair sampling
plan per render. Only exact host pairing methods (including the separately
proved legacy payload slot) can supply a rich anchor; duplicate or malformed
strong endpoints remain ambiguous and weak candidates never become scroll
matches. At most 1,024 mutually unique rich pairs are measured, plus all
independent bounded source alignment samples. Sparse reviews retain all
eligible pairs. For denser reviews, reserve up to 768 measurements for
genuine enrichment (note, diagram, image, media, attachment, reference),
with the remaining budget for source/formatting/structure. Unused capacity
is reassigned; deterministic uniform samples ordered by original document
ordinal cover the complete groups, not only their start. Full rich
correspondence, change markers, direct pick, selected change, evidence,
merge choices and export remain intact. Actual DOM geometry is always
remeasured after layout invalidation; only the immutable sampling plan
is reused. The monotone linked context map remains an interpolation,
not a claim about unplaced material.

Actual headless geometry instrumentation: with 30,000 verified pairs
including 100 notes and 256 exact source anchors, both-pane rich geometry
reads fall from 60,000 to 2,048 per rebuild, preserving all 100 notes and
all 512 source geometry reads. Exact affine scroll oracle and fresh changed
geometry pass. The 500-pair sparse case preserves all 1,000 rich geometry
reads and identical anchor positions. Dense 5,000-pair mixed case evenly
selects 768 enrichments and 256 other exact identities regardless of host
matching order. User-selected navigation remains independent of sampling.
Headless timing is informational, not physical webview responsiveness.

## 31 Dec — Lossless bounded compact visual-review transport

Dense saved-file rich diff and four-pane merge models can now be sent
using a versioned, literal JSON dictionary/array transport rather than a
repetition-heavy object representation. The browser reconstructs the
complete typed model before the existing independent inert frame security
checks, with no changes to semantic pairings, source cues, merge choices,
record identity, or author-visible formatting. The normal JSON path
remains for small and sparse large comparisons. To avoid an avoidable
encode/decode cost, compact transport is considered only for dense
(8,000+ record descriptors and at least 12 MiB decoded JSON) or
near-budget (at least 16 MiB) models, and only used when actual escaped
payload shrinks by at least 10%. The decoded 24 MiB budget remains
unchanged; no parser, node, media, source or rendering limit is raised.
Bounded 4,096-entry short dictionary, depth/value/array/object budgets,
exact decoded UTF-8 JSON byte accounting including controls and surrogate
cases, no duplicate keys or prototype keys in compact form. The normal
legacy path handles non-beneficial or unsupported encodings. A refused
compact bootstrap shows a safe fallback message and does not open a
choice API or frame. This is display transport, never on-disk format or
mutation authority.

Actual private in-memory style-dense 20,000-row subset of SmSurface:
14,176,111-byte old page to approximately 8,099,267-byte compact page,
all 17,301 record IDs per pane, source text and exact typed frame cues
verified; decoded model SHA exactly identical. All three actual large
sparse source pairs preserve the exact legacy payload (fixed bootstrap
asset adds about 8 KiB). Dense transport is a size/initial-decode cost
tradeoff, not a native speed claim; in the headless model packing and
decoding took longer than legacy JSON, so ordinary large sparse pairs
remain uncompressed. This is a foundation for future text-heavy layout
capacity, not a claim that the current 85k renderer budget is increased.
Test actual large typed two- and four-pane models, browser-global decode,
forged data refusal, safe fallback bootstrap, exact Unicode and old
small legacy behavior.

## 31 Dec — Separately bounded exact text-heavy visual review capacity

For independently verified exact raw/EOL source layouts, the visual
review host and the restricted typed DOM renderer now separately count
simple source nodes and complex nodes. The ordinary 85,000-node budget
is unchanged for legacy/lossy or complex layouts. A text-heavy view
can extend to 120,000 actual nodes only while complex nodes stay at or
below 12,000. Simple means an actual projected nonempty source text
node, bare break, or simple source span with at most one style attribute
and up to 64 source text children. No arbitrary rich atom or media
counts as simple, no unsupported markup gains authority. Host exact
typed/raw range proof must succeed; frame independently validates its
own typed shape, node count, style/media safety and existing depth/data
budgets. The extended marker alone is not permission.

The ordinary 24 MiB decoded display budget remains. A separate compact
wire profile can carry up to 32 MiB decoded JSON only for a verified
two-pane pair with at least one genuinely expanded rendered source
layout, independently recounted on host and decoder, source text
units <=2 million per pane, original semantic inventory/pair bounds,
and packed output below existing 24 MiB page limit. Full decoded typed
model is still validated by the restricted frame. No broad four-pane,
complex document, input source, HTML, media, SIP or save authority
budget expansion. Invalid or misleading profiles are refused.

Actual authorised source units, read-only with synthetic alternating
line-color spans and note buttons, independently reconstructed from
exact source with a one-glyph in-memory branch change: Surface
96,483 nodes/30,549 records, decoded24,802,280 bytes, packed page
14,443,687; Curve77,354/24,774 decoded19,850,966, page11,408,878;
Brep107,310/34,036 decoded27,585,539, page16,230,316 using the extended
wire profile. Both visible glyph cues, all record identities and
represented sample points in each headless typed frame matched. Prior
85k host refused dense Surface/Brep, and even after node counting
Brep needed the qualified payload profile. This is capacity, not a
claim of native speed (host model preparation for these dense
synthetic layouts takes multiple seconds). Native Windows testing
and performance profiling of dense semantic inventory remain next.

## 31 Dec — Reuse the immutable lexical editor projection for visual preparation

The semantic inspector and visual-tree builder formerly each parsed
and projected the same exact saved editor fragment. The dedicated
internal fidelity inspection path now retains the one lexical tree,
issues and raw projection for the same immutable exact input, checking
the fragment identity before use. The public semantic inspection
shape remains unchanged; no parsed tree is added to persisted data or
remote interfaces. Unavailable inspection retains the previous
independent parse path. The visual typed projection and ordered exact
source text range proofs are still independently reconstructed; a lexical
snapshot is not source mutation authority. Standalone-derived and
conventional source verification, root attributes, diagnostics and
legacy fallback retain the same semantics.

Actual instrumented read-only 3,000-line styled comparison: four full
lexical parse and raw-projection calls reduced to two across the two
panes, complete visual model SHA identical. Actual private in-memory
dense Surface/Curve/Brep and sparse Surface comparison complete model
SHA identical old/new, including exact source cues, all record identities
and linked alignment. Headless time varies (some dense runs improve,
some noisier); no native UI or universal speed claim. This eliminates
a redundant parse/allocation, not the remaining per-record anchor and
semantic comparison costs.

## 31 Dec — Exact repeated own-tag evidence reuse for dense formatting

Within one immutable semantic inspection, identical authored own
markup of non-atomic formatting spans can reuse semantic hash, raw
own-tag hash and literal attribute-summary evidence. Keyed by exact
opening/closing/name and raw own text (not a fuzzy style identity),
limited to 1,024 entries, 4,096 characters per exact own tag and
1 Mi characters total. Each record receives independent attribute
summary objects. Subtree hash, children, source ranges, source anchor,
context, IDs, media/note payload and all author-visible identity
remain independently determined. Distinct serialization with the same
canonical style still keeps its distinct raw hash; no cache reuse
across inspections, no mutation or source/save changes.

Actual read-only large source models with synthetic style spans and
notes, one glyph edit: all four complete typed visual model hashes
identical prior/new (three dense and one sparse supplied source unit).
Instrumented SHA creation calls Surface366,746→183,674, Curve
297,418→148,954, Brep408,606→204,636; sparse Surface unchanged578.
Headless host prep dense prior/new 8,502→5,693 ms,5,015→3,781 ms,
6,869→4,983 ms in this particular benchmark, not native GUI latency.
Exact source alignment, full identity records and formatting unchanged.
Regression checks differing text/subtree, line/source context, own-tag
serialization, independent mutable summary copies and memo saturation.

## 31 Dec — Inspect the active saved explanation pair directly

The new **Spectral Web: Inspect Saved Explanations for Active Pair**
command, also in Workbench → Edit & explain, starts from the focused
named source or its ready, bound rich editor. It finds the conventional
source + .html companion and presents one native confirmation containing
both exact local filenames and SHA-256 digests. No four-/two-file
picking or recapture after confirmation. The same immutable captured
pair feeds the existing complete note/media context inspector, with the
same inert page, verified navigation and optional NEW JSON export.
Ordinary source and companion bytes are not modified. The user sees
saved evidence, not an unsaved rich draft.

Missing, dirty, aliased, untrusted, remote, untitled, ambiguous or
unready inputs refuse; an HTML-only editor must first establish a saved
pair. A changed or unverifiable projection never counts as verified
evidence. The explicit two-file command remains for alternative naming.
Workbench refuses a focus change through its menus. Focused tests
exercise the actual registered palette and workbench handlers, native
modal capture, cancellation and stale-input refusals under a host mock.
Real VS Code desktop display is still a separate smoke check.

## 31 Dec — Keep the full HLT large-review regression on a slower host

The active saved explanation candidate's original full matrix passed
1,191 web tests and 96 of 97 core groups. The unchanged HLT exact
rendered choice material location group hit its 120-second subprocess
ceiling, as did an isolated retry. A separate diagnostic run of the
identical unmodified Tcl test with a bounded 360-second shell limit
completed all 1,145 assertions in 178.704 seconds. The representative
35,385-row / 128-hunk workload still showed identical raw material
and twelve selected spans; uncached 3,852 selected chunk calls versus
zero for the cached proof (77.966 s versus 2.260 s for those twelve
lookups on that run). The intentionally slow legacy reference shape
and uncached proof remain tested. The changed test launcher grants only
this group a finite 360-second ceiling; no product behavior, assertions,
fixtures or test count is removed. Both original failures are retained
as evidence; the changed launcher requires a new full matrix.

## 31 Dec — Bounded literal HLTdiff note and attachment popups

HLTdiff review buttons previously inserted embedded bytes directly
into Text (incorrect for multibyte Unicode), and clicked file
references used an unbounded read of any existing path. The common
literal popup path now decodes exact UTF-8, normalizes EOL for display
only, keeps indentation, and bounds text previews to 256 KiB. Binary,
malformed, control-laden, over-limit and unavailable data produce
truthful inert diagnostic text. Referenced files are read only by the
explicit popup callback, require a named absolute non-UNC regular
file and use the existing bounded raw snapshot (including
final-component and parent identity and exact byte-count checks).
Path/title length is limited for this preview. Never execute or
navigate an attachment through this path. Full embedded atom/raw
tokens are preserved; external data is not falsely claimed copied.
No source or merge/save modification.

Actual headless callback tests invoke referenced and embedded Unicode
note buttons, binary attachment, malformed/oversize payload and path
refusals, late inconsistent snapshot, stale embedded callback; verify
literal whitespace, raw atom and external byte equality after all
outcomes. Unix symlink/FIFO fixture proves refusal before content read.
Native Tk popup display remains a separate smoke check.

## 31 Dec — Check AI insertion request templates safely offline

Dedicated Node and Tcl SIP/1 clients now accept
`--check-json <request.json|->` without a port. The action validates the
same bounded strict UTF-8/JSON/schema and encoded wire size as the live
client; Tcl additionally checks its locally supported payload/position
subset and existing fixed digest helper for proposals. A never-sent
synthetic placeholder token satisfies the shared wire parser; this
mode does not read the environment's actual token, open a socket,
perform insertion/Save or inspect live source. Exit 0 emits fixed
payload-free local status (sent:false, authorizationChecked:false,
documentChecked:false); malformed/unsupported local templates exit 3.
The result is not a correlated SIP receipt or capability/index proof.
No live grant or protocol expansion. Existing commands, real token
handling, reply authentication/correlation and no-auto-retry remain
unchanged. Guide and quickstart describe the distinction.

Actual CLI subprocess examples check stdin and named files, notes,
Save and source proposal, malformed UTF-8/JSON/duplicate fields, token
field, evaluator/unknown options and oversized data, and Tcl refuses
unsupported raw HTML/inspect before sending. Host tests make reads of
the real environment credential and socket invocation fail; offline
validation still succeeds. Extracted allowlisted AI client kit separately
exercises offline checks as well as existing scoped loopback operations.

## 31 Dec — A single verified standalone source/rich pair ZIP

The browser editor now has a Source file → Download verified pair
(ZIP) action for an exact bound source. It creates two conventional
safe relative basenames only, deterministic uncompressed ZIP with
UTF-8 filename flag, independent limits, CRC per file and consistent
local/central offsets. The companion is constructed from the same
exact source bytes, not a separately saved or guessed version.
The existing unchanged companion export remains strict. Annotation-only
pair download preserves original UTF-8 including BOM, CRLF and
whitespace. Actual code edits require the existing explicit review
dialog with proposed exact bytes before pair approval, then recheck
source, captured rich tree, detached clone/media, styles and binding.
Cancel/stale/one-shot guard prevents late download; no new saved-disk
claim, no rebind, no source/HTML overwrite. Extract into a separate
folder. Portable path/device/reserved-name, byte/string budgets and
malformed/ambiguous projection refusal. Ordinary separate exports
unchanged.

Generated standalone core exact shared modules, independent ZIP
directory/parser/CRC checks, actual toolbar callback, Unicode name,
note preservation, source bytes and source/metadata projection;
changed-source approval, cancellation, duplicate click, late source,
rich, style or binding change refusal. Private full SmSurface.cpp,
SmCurve.cpp, SmBrep.cpp test generated synthetic plain-source rich
companions plus one note: exact source bytes and verified semantic
projection, real independent ZIP CRC/name/metadata checks; no private
fixture archives retained or included in a product deliverable.
Native browser responsiveness remains unverified.

## 31 Dec — Local native VS Code performance diagnostics

Cloud operation models have made large-file highlighting substantially
less expensive, but cannot measure Jayanta's Windows webview itself.
The rich view Options menu now offers default-off local Start/Stop
performance diagnostics and read-only Show performance report.
Bounded last32 numeric records of actual double-click highlight,
regex-search highlight and deferred rich-change serialization paths,
with synchronous elapsed ms, match count where applicable, and
optional two visible animation frame opportunities (not compositor
paint or host completion). No source/search terms, names, paths,
document IDs, timestamps, network, telemetry or automatic sharing.
Reset/stop/visibility/eviction invalidate outstanding frame callbacks;
clock/frame unavailable does not interrupt editor operations.
Viewing cannot replace a pending note edit. User can manually copy
the report to assist a real native latency investigation.

Focused pure timing and actual toolbar/double-click/regex/sync code
tests exercise opt-in lifecycle, bounded immutable copies, stale and
hidden frame refusal, safe clock failure, no content capture, exact
highlight counts and source bytes unchanged. Native performance
measurements require actual Windows webview smoke, not implied by
headless model timing.

## 31 Dec — User-reported rich modified feedback, double-click and opening latency

Jayanta reported intermittent double-click highlights (third click
sometimes needed), no plain native white dirty dot on rich-only edits,
later M after Ctrl+S, and slow first opening of SmSurface.cpp. The
actual default word selection path depended solely on browser
selection at the dblclick event. Now real pointer hit checks the caret
text node and candidate token's rectangle, preserving verified
selection/configured token modes and synthetic local selection.
Whitespace, controls, stale unrelated selection and triple event
cannot invent a word.

Rich-only edits need a separate visible persistence indicator, since
CustomTextEditor uses the compiler source TextDocument as native
dirty authority. No artificial source edit. The local badge marks
unsaved immediately, rich tab title follows host-acknowledged exact
rich draft, and only an exact generation/mutation-epoch matched
confirmed rich save clears the badge. Local exact undo to saved DOM
has an independent baseline. Cancel/error/newer edits/refresh review
remain unsaved; typed authorized Save uses matching live epoch.
Git M is the separate VS Code file-modified decoration, not a disk
save confirmation. HTML-only existing editor title workflow retained.

Large plain first open now has a loading status before async companion
read and initialization. The host's missing-companion flag is checked
against the exact literal source generator, then the live DOM's flat
text/BR structure is proved in one direct projection. Skip redundant
rich-control hydration and duplicate generic projection/serialization
only for verified generated plain markup. Rich, unexpected or stale
markup still uses the established hydration and mismatch/recovery
flow. Readiness snapshot reuses the actual projected text and exact
live serialized markup, never simply trusting metadata.
Native Windows rendering/mouse timing not certified; local performance
report from preceding checkpoint available for user smoke.

Focused tests cover intermittent selection timing, geometric fallback,
configured tokens/SVG/controls, rich-only title and saved
acknowledgement with unchanged native source, local clean/dirty/
review/save-failure and stale epochs, actual large plain opening
operation counts and generic fallback.

### 2026-12-31: Explorer multi-selection visual comparison

Two explicit local Explorer context commands use the right-clicked primary file as left and the other selected file as right, eliminating per-side picker dialogs. Conventional source/HTML and standalone HTML-only review remain different authority modes. Input snapshots, physical alias checks, native path/hash confirmation, and post-confirmation revalidation precede the existing inert visual panels. Native Windows/VS Code callback and UI testing remain pending.

### 2026-12-31: opt-in first-opening performance evidence

Added a local one-shot measured opening command and a separate read-only Output report, distinguishing host target/companion/state/build/handoff/actual accepted snapshot offsets from renderer parse/DOM/source projection/snapshot/main-handler offsets. Ordinary openings do not load the diagnostic helper or publish a report. Exact current panel/generation and the existing verified readiness path determine completion, with no changes to source authority or persistence. Reports contain fixed timing fields and bounded source length/companion status only, no code, paths or telemetry. Native startup and real compositor timing remain unverified.

### 2026-12-31: compact exact large plain-source opening transport

Newly generated large plain layouts can omit duplicate escaped HTML from the startup payload only on direct missing-companion evidence, exact source, unchanged version/generation, clean source and verified normal host state. Host retains full original HTML/authoritative source, renderer derives the same escaped source and independently projects the actual flat tree. Rich, dirty, stale, HTML-first and review-required inputs retain full transport. The real private large C++ fixtures showed about 55% smaller actual host-generated startup pages, with exact source and identical modeled live snapshots; wall timings remain model-only and native GUI validation pending.

### 2026-12-31: actual Git unmerged index conflict review substrate and offline workflow

Capture both conventional files' six actual regular stage blobs in SHA-1/SHA-256 repositories with exact literal NUL-delimited path/stage checks, independent Git object hash and UTF-8/byte budgets, disabled optional locking/network/fsmonitor, and repository/root/index-stage revalidation before and after. No inferred missing stages or ancestry claim. Wrap semantic source/rich choices in exact selected-stage binding and provide read-only CLI/offline page and audit. Actual temporary Git merge fixtures test two-round choice output, stale index replacement/race, literal paths, malicious mode/entry refusal, no index/worktree changes; no native VS Code workflow or automatic merge application yet.

### 2026-12-31: native VS Code Git index conflict preview

Registered explicit trusted-local repo/source selection with native confirmation of exact stage identities. Existing semantic review/choice engine now supports a native preview-only panel bound to the real selected index stages. Worker recheck transports only local identity and stage evidence, not six large bodies; actual stage map and repository verified before initial display and before/after every choice round. Stale stage/trust closes availability rather than silently recapturing. Navigation, audit writes, export/adoption and Git mutation deliberately unavailable. Native host model and real disposable Git index fixtures verify both rounds and stale/forged action refusal; actual desktop test pending.

### 2026-12-31: faithful rich layout for captured Git conflict stages

Shared pure six-input fidelity model validates all original byte fingerprints and preserves existing local saved-file authority checks. Native index preview opens an inert side-by-side ours/theirs rich layout and, only after verified combined choices, a lower index-stage-1 versus merged-output row. Exact index binding and parent review revision, async stage rechecks before and after preparation, focus checks, and retirement on dirty/revised parent choices prevent stale layouts. A discovered in-flight retirement race was reproduced and corrected before the gate. Child has no choice or file/index write authority; parent owns choices. Native GUI pixels remain unverified.

### 2026-12-31: direct preview choices in faithful Git index rich layout

The faithful child may now submit a bounded displayed source/rich conflict choice through the same parent semantic recomputation used by the native index preview. Explicit preview-only authority, current layout binding/review/revision/catalogue and live epoch checked; actual selected index and repository identity rechecked before and after recompute. Successful choice advances parent and rebuilds the faithful child from current data; dirty parent retirement/stale stage cannot advance the preview. No index/worktree/file, automatic merge application, navigation or export authority. Actual source then rich choice rounds, stale/forged/duplicate requests, already-current and late stage drift/parent dirtiness verified in genuine disposable Git fixtures.

### Exact Git index conflict snapshot export (offline CLI)
- Added a two-step, new-only export for a fully verified source/rich index conflict review. Distinct index approval/receipt formats bind all six stage blobs, choices, output hashes, annotation provenance, canonical destination and repository/destination identities. Native review remains preview-only.
- The selected real Git stage table is verified before publication and before/after the completion receipt; stage drift aborts and rolls back only verified owned output. No Git index/worktree modification, auto-application or inferred ancestor. Existing historical/local export contracts remain unchanged.
- Focused disposable-Git regressions cover approval mutation, resolved stages, stale midwrite/receipt races, path aliases and existing destinations, the actual two-command CLI and exact returned bytes. Native Windows verification remains pending.

### Isolated Git index export in VS Code
- The parent index conflict review now offers new-only export from verified combined output using a native outside-repository parent picker, exact review-bound proposal, checkbox and separate native confirmation. The rich-layout child retains preview choices only; no working-tree mutation, navigation or audit authority.
- Pending approval is revoked on dirty/revised parent choices, stage changes, trust loss or panel disposal. Actual Git stage rechecking and exclusive publication use the separately verified offline transaction.

### Dense HLT merge slicing acceleration
- Native hltdiff merge construction and exact rendered-location proof now reuse two bounded operation-local sparse token checkpoints for sufficiently large rich streams. The checkpoint carries the original logical row and open style stack and reuses exact last-definition style lookup; it is selected only strictly before the requested row. This avoids scanning from the beginning for hundreds of separate hunks even when source and annotations are interleaved as many short tokens.
- Unchanged slicing/output semantics (including style spans, empty rows, embedded atoms, repeated same-row tokens, late style definitions and legacy crossed spans); deep or oversized streams fall back to exact traversal. Cache scoped only to a synchronous merge/proof; no skipped review, current draft, external dependency or commit checks.
- Headless synthetic dense workload, 96 exact slices: 268,099 -> 2,922 text-token visits; about 944 -> 20 ms. Actual selected mixed merge builder 1,935 -> 75 ms in one headless run; exact raw rich output and rendered location retained. This is not a measured Windows UI speedup.

### Large formatted popup search in standalone and VS Code
- The formatted-popup literal-search renderer in both browser and VS Code editors now intersects ordered text-node ranges with ordered non-overlapping literal matches in one pass, instead of comparing every match against every text node and sorting the results. For dense ordinary HTML text, replace each matched Text node once with literal text and safe highlight spans; keep the original backwards Range path for small or non-HTML nodes.
- All exact hit pieces and current-match underlining are retained across formatting boundaries; original parent elements, text content, and compiler source are untouched. This change is scoped to formatted popup highlighting, not a change to search semantics or text-input overlay.
- Synthetic 12,000 nodes and 12,000 matches: 144 million former pair checks versus 71,997 interval endpoint reads; exact pieces matched old independent oracle; about 709 -> 6.6 ms planning in one cloud model. Dense actual popup DOM-model search 1,000 matches / 1,500 cross-style parts, 0 per-hit Range operations, 1,000 text-node replacements, literal text/formatting preserved. Native browser/Windows timing remains outstanding.

### Immediate navigation over large formatted-popup search results
- Standalone and VS Code formatted popup Find now retain a bounded weak-key exact live highlight session (up to 20,000 pieces). Next/Previous update only the old/new current hit groups and their underline, including all cross-style parts. No text-tree rebuild, normalization or hit recreation while the same connected popup, literal query, colors and DOM remain valid.
- MutationObserver detects child/text/attribute changes; pending synchronous records are checked before reuse, only expected current class/style mutations are drained, and clear/query/color/replaced target discard old evidence. If observation is unavailable, scope exceeds bounds or any hit proof fails, normal literal recomputation is used. Deferred scroll/focus are fenced by current target/query/generation, so rapid Next/Previous or cleared/replaced results cannot navigate stale elements. No editor/source or remote authority is affected.
- Model: 2,400 literal matches across 2,400 formatted text nodes; 200 successive Next/Previous actions reuse one tree walk and unchanged hit identities, zero additional highlight creation/clear/normalize calls; exact selected ordinal and one final current scroll/focus. Native Windows/browser timing remains pending.

### Immediate literal navigation in large textarea note overlays
- The same bounded live-group mechanism now covers the plain-text note textarea/overlay in both web editors. It additionally verifies exact current textarea value, generated overlay identity/parent, literal offsets and complete overlay text before reuse. Programmatic value changes (which do not trigger DOM mutation records), observed overlay changes, query/colors and identity replacement rebuild normally; caret selection remains at the exact literal start, never edits the value.
- Generated overlays are tracked by weak identity, not an arbitrary matching ID/class. Reusing an overlay for a replacement textarea retires its previous owner's observer; only actual generated overlays are cleared or relocated. Deferred scroll/focus requires the current target, value, query, overlay and generation. Small/oversized/unsupported observation retains normal rebuilding.
- Model: both editor variants, 2,400 literal textarea matches and 200 consecutive Next/Previous actions, same overlay/hit identities, zero repeated overlay rebuilds, exact text and caret; one final current scroll/focus. Native browser/Windows verification remains pending.

### Exact displayed semantic-image freshness in HLT merged preview
- Native hltdiff now retains the exact verified external image dependency snapshot for the current rendered merge, including semantic PNGs added to a manual raw draft rather than present in either original. Same raw HLT and same v2 decoded pixels no longer imply the previously reviewed asset revision is current.
- Recheck dependency bytes/identity after render and native serialization, on unchanged-raw refresh, during merge preparation and at last precommit. If a captured image changed, hide its stale pixels in a provisional read-only text recovery, preserve the raw draft and refuse publication. Retrying unchanged raw (even explicit refresh or restoring old bytes) cannot silently recapture; a fresh comparison or deliberate corrected raw is needed. Unsynchronized rich changes are protected by existing guard. Embedded image proof and existing passive reference handling are unchanged.
- Actual disposable v2 same-pixel different-PNG regression covers manual raw image absent from both captures, stale before refresh/save, unchanged raw retry, restored prior bytes, fresh review, candidate/precommit and native restore race. No original source/image writes by product; native Windows GUI remains unverified.

### Inspect annotations in the actual HLT merged result
- Native hltdiff now offers **Merged annotations** beside the original metadata inspector. The verified current merged raw/rich snapshot retains bounded display-only semantic image and passive reference evidence from its existing strict render. The inventory counts notes, images, media, attachments, command/verifier/generator records, passive references and opaque records and lists up to 256 with actual raw pair and logical row. Labels are literal, control/bidi escapes are visible, arbitrary embedded payloads are not decoded or opened; reference-scan omissions remain explicitly counted by carrier type.
- Requires clean exact current raw/rendered state and freshly rechecked comparison, side drafts and previously captured dependencies. Dirty, provisional, stale or over-budget state refuses; no new reference/attachment discovery. A fresh Raw->Rich refresh re-establishes summary after edits. Click a verified row for a blue internal row marker (not inferred exact atom or source change) only after current snapshot and independent native shape proof; old or forged row IDs refuse. Closing/recreating the inspector or changing the review retires its authority.

### Exact native atom navigation from merged annotation inventory
- Merged annotation inventory now attempts the actual one-index native Text atom (not just its logical row). Stronger proof requires exact ordered raw/native literal material including every retained atom token, identical total native count -indices, exact prefix and one-index counts, matching logical row, and an independent single image/window dump with exact already-retained original token. It never invokes an atom or opens content.
- Same-row identical note records use independent exact offsets; mapped image/window identity mismatch, unmapped token or platform index-count disagreement conservatively uses the previously verified row instead. The inspector explicitly reports exact atom vs row-only status; blue marker is internal and source/merge state unchanged.
- Headless model verifies actual single native-image cell and two different same-row identical-note cells, prefix/count/dump/identity refusal including unmapped native name; native optional physical Tk semantic test extended (unavailable in cloud).

### Native editor annotation navigator
- Navigation → **Inspect annotations (read-only)** is a dedicated, paginated live inventory of the current native editor's note/image/file/media/hook and unmapped objects. It lists actual native Text positions, safe mapped basenames and counts; no files are opened, media decoded, hooks activated, HLT serialized or source written. Existing List of Notes remains unchanged.
- Locate verifies exact current source text, full native image/window dump, document generation/path/widget identity, chosen mapping and one-index native cell dump before scrolling and moving the insert mark. Two notes sharing the same filename on a row remain distinct. If the source/editor/mapping changes, refresh explicitly. The inspector retains one bounded snapshot, pages 200 rows at a time, and releases it when closed. Coordinates are native Text indices, not SIP source offsets.

### Read-only native note preview
- In the native annotation navigator, **Preview Note** is a separate explicit local action. Inventory/Locate still never read attachments. Preview verifies the exact selected current N cell and mapping, then accepts only an absolute canonical regular .txt note within the current named document's canonical folder, with no symlink below that folder; bounded 64 KiB exact strict UTF-8, independently rechecked note bytes and current editor after reading. It presents a plain read-only snapshot inline, with control/bidi characters visibly escaped, without moving the caret or invoking the note's button. Hooks, media, arbitrary file references, outside/relative/symlinked/oversized/invalid notes and stale mappings refuse. Refresh/page/selection changes clear the preview. The normal human N button remains available for deliberately trusted notes outside this conservative preview.

### Four-guide skills release invariant
- A deterministic local sync/check command rebases Markdown links from the two canonical shared guides into root skills/ without rewriting fenced examples. The two native guides remain canonical in skills/ and are never rewritten by sync. The core release gate now verifies exactly four regular guides, nonempty current canonical copies, and all ordinary local Markdown links resolve inside the release; it rejects missing/stale/extra/symlinked guides and broken or escaping links. This protects every ZIP drop, not just a one-time copy. The canonical HTML walkthrough now points to typed SIP rather than a legacy evaluator.

### Offline native HLT annotation candidate CLI
- The shipped Tcl 8.6 `development_tools/JMWrap/spectral_hlt_annotate.tcl` builds new noncanonical HLT candidates for literal EN notes and real decoded-pixel-verified static PNG EI. Explicit local input paths only; no HLT eval, old asset resolution, server/grant or original rewrite. Supports absent canonical HLT with explicit --new, existing companions, chained candidates, unique exact anchor-file across T records and deterministic before/after owning-T placement with preserved relative atom/style ordering. Each candidate reconstructs the exact old native-logical list after removing the one insertion/split, proves complete T projection to the raw-source logical view and independently rechecks exact captured source, HLT, anchor, payload and output bytes. No canonical overwrite; exclusive creation and uncertain candidate recovery. Optional local SHA-256 receipt fields omitted if unavailable/over bounded helper; source bytes comparison remains exact.

### Offline HLT data-only batch plans
- The offline native annotation command now also accepts a closed strict version-1 JSON --plan-file (1 MiB, 1–32 unique items, ≤8 PNG). Entries contain only literal anchor, side, ID, note text or inline canonical PNG Base64; no paths or commands in plan. Resolve all exact anchors against one immutable logical source before PNG processing, validate all payloads, then construct one candidate in an ordered single HLT pass. Stable manifest order at identical cut within one T, explicit before/after owning-token order across old zero-width atoms. Independently reverse only known inserted records and split T fragments to prove old logical list exactly equal, full T projection and original source/HLT/plan raw-byte rechecks before/after exclusive candidate. Receipt items in manifest order include exact scalar positions and new PNG pixel identity. Native guide includes batch examples. Single CLI remains compatible.

### Semantic labels for offline native raster annotations
- Optional paired --image-id/--alt-file on a single PNG, or alt on an inline PNG batch item (manifest ID then persists), uses the shipped v2 semantic codec to surround exactly the inserted EI with a P/S//S group. It independently verifies the actual embedded bytes' decoded RGBA SHA-256, binds exact ID/accessible text/pixel digest, refuses collisions with all existing reserved definitions or image labels, refuses malformed/control/bidi text and conservative native aggregate byte budget overflow without reading old referenced images. Old list reconstruction removes the entire group and restores the exact old records; normal unlabelled PNG/note routes unchanged. Label file raw bytes and plan bytes are separately checked before/after, no source or canonical HLT write, no remote insertion grant. Actual HLTdiff proof verifies the label and pixels; optional real native Tk restore/save fixture extended.

### Explicit native live semantic image inspection
- Annotation navigator now offers **Inspect Image Label** on a selected actual native raster cell. Initial inventory and Locate remain no-read/no-decode. Explicit inspection proves current source/glyph/generation/path/widget/mapping and exact native one-index cell, one unambiguous reserved v1/v2 ID, exactly one inert metadata tag span with no bindings or rendering options, and current registered Tk photo dimensions/bytes. Fixed typed helpers verify v1 canonical transport or v2 decoded RGBA; recheck full selected native evidence, tag metadata and photo bytes after proof. Display literal accessible text/ID, dimensions and matching digest in read-only pane (control escapes). No backing attachment paths read, no activation, caret movement, source/HLT writes or remote authority. Unlabelled/malformed/duplicate/wrong-range/active/stale/over-budget images refuse.

### 2027-01-01: Exact repeated SVG label highlighting in both web editors
- VS Code's search previously replaced an entire SVG Text node for its last match, detaching earlier planned hits from that same label while counting them as successful. Search now preserves the original prefix node during descending text-only splits, so all repeated and cross-format label pieces are actually highlighted and remain navigable. Other direct SVG editing operations keep their existing route.
- Whole-word and regex searches protect controls, attachments, SVG metadata, hidden definitions and foreign objects; VS Code isolates each visible SVG text label from adjacent labels so regex never invents a match across distinct diagram labels. Standalone also protects nested SVG metadata/definitions.
- Both editors capture clean SVG parent fill before any highlighting DOM mutations, once per matched parent, rather than forcing per-hit style calculation after mutations. Standalone overlap-clearing retains its existing fresh-style path when a parent may change. The 800-hit single-label cloud model verifies all actual spans, original fill and exact label text with 1 pre-mutation fill read and 0 late reads (standalone formerly 800). No compiler source change or new remote authority.
- Focused actual-editor headless tests and optional real browser smoke extended. Private real-source headless regression on SmBrep/SmCurve/SmSurface retains all 2,891/2,197/2,643 whole-word and regex matches, exact logical source, zero per-hit Range creation and only 200 listed rows per page; no native Windows timing claim.

### 2027-01-01: Clone-free local editor indexing and late-line navigation
- VS Code local legacy editor-index text used to clone every DOM descendant, remove line numbers and cursors, then project text. It now computes the identical result from original node identities, omitting only the same topmost transient markers outside authored rich atoms. Exact existing block/table, literal CR/LF, indentation, Unicode/UTF-16 and authored SVG/attachment marker-name collision behavior retained. This is distinct from (and does not broaden) SIP/compiler source coordinate or save authority.
- Two-ended selection uses one synchronous unchanged indexed text snapshot, rather than rebuilding several times. Line/index conversion scans newline boundaries without whole-file split/slice arrays; pure core helper and live implementation remain equivalent. At a known live BR the text-only TreeWalker starts there, not at the document beginning. The same legacy native cell and end behavior retained; no persistent cache, source edits, DOM mutation, or change to source/rich projection semantics.
- Cloud model verifies exact old clone/remove/extract oracle on rich blocks/tables and 256 random mixed trees, 18,500 line/index inquiries over 500 mixed CR/LF/Unicode texts and inverse cases, shared selection snapshot and direct late-cell successor. On a 12,000-line flat model 24,000 cloned nodes become zero and the known late BR successor visits one node. On the three authorized actual C++ sources, exact old/new model projection, no clone (formerly 52,553–73,236 node allocations), late successor one visit; actual native browser/Windows verification remains pending.

### 2027-01-01: Bidirectional standalone local editor coordinates
- The portable browser editor's legacy index-based local Insert/Note/Cursor/Select/Move/Go To commands now share one read-only, iterative coordinate walk. It no longer normalizes the live DOM or searches the first occurrence of repeated text segments, loses explicit empty rows, scans the entire tree for `end`, or uses an indexed-sibling search per inverse boundary. Two selection endpoints resolve in one synchronous pass. This is deliberately distinct from SIP's verified source-space coordinates.
- Local indices are 1-based line, zero-based UTF-16 column. Literal CRLF/LF/CR and explicit BR establish rows; adjacent Text siblings split across CRLF count as a single newline without merging them. DIV/P starts a row if the previous row is occupied, with no synthetic leading blank and no extra closing break; empty blocks preserve their row. Text across formatting boundaries accumulates actual column, `line.end` returns the actual segment end, invalid/out-of-row indices return null, and exact document `end` is a constant-work root boundary.
- Numeric coordinates retain left text-boundary affinity and count authored rich label text; actual transient cursor/line-number markers outside rich atoms are ignored, including inverse refusal for a caret inside an omitted marker. Authored marker-name collisions in SVG/note/attachment content retain their coordinates. A trailing complete rich atom's `line.end` is its external boundary. Line-wise clipboard paste now derives the end from the same exact current caret index, refuses an unresolved or internal-rich end before inserting or clearing redo history; explicit local rich insertion remains available. No new remote grant, source projection or canonical file mutation.
- Nine focused actual-code headless tests repair the seven previously reproduced defects, prove identity preservation, repeated and split CRLF, inline and empty rows, rich markers, invalid/end, actual local text/selection and guarded line paste, 180 independent flat and 120 nested randomized row/coordinate roundtrips. On 1,024 flat siblings root inverse is now 1,024 indexed child reads rather than 524,800; document end uses zero child reads/normalizations. Actual native browser smoke extended; physical Chromium/Windows verification pending.

### 2027-01-01: Clone-free exact source projection in the portable editor
- The portable standalone exact-source binding, source download, companion/pair verification, guarded clipboard and rich-media placement repeatedly used a projection that cloned and removed excluded nodes. They now use the existing shared read-only source projection with a static identity set, followed by the same EOL normalization. This is the compiler-visible source view, distinct from the rich-inclusive legacy local indexes. Actual old clone/strip and new projection are exact equivalents for element and detached fragment roots, including tables, whitespace, CRLF joined across removed rich atoms, Unicode and authored rich marker collisions.
- Necessary detached transaction copies, rich companion serialization, prior-draft recovery and immediately-before/after source and exact HTML identity checks remain unchanged. Actual portable source bind and verified source download require zero live editor clones; verified pair export retains two deliberate detached rich envelope copies (preview and recheck), but no projection re-clone. Stale source/companion/disk inputs and changed code still require existing review/refusal.
- New exact-projection wrapper and 240 independent randomized element/fragment old-clone oracle cases, and a real portable bind/source/paired ZIP transaction with clone-count assertions. The source and nonmutating rich node identities remain exact; physical browser fixture now refuses any projection clone on a live root or fragment. Private actual C++ flat DOM model shows 52,553–73,236 previous cloned nodes to zero on each projection; headless allocation/timing only.

### 2027-01-01: Portable editor large-document double-click and opening parity
- Standalone `spectralMultiCursor.html` now uses the same clicked-token / whole-word double-click convention as the VS Code rich editor (including underscore and dollar identifier characters). Explicit toolbar regex retains its existing meaning. Pointer hits on whitespace or interactive controls do not reuse a stale selected word; triple clicks do not launch another search.
- Flat text uses an exact literal matching planner; session-created simple highlight spans are restyled in place on an exact repeat, without splitting, cloning or clearing them. Rich/mixed/author styling retains the existing conservative path. Double-click requests exceeding 16,000 visual pieces refuse before mutation; explicit regex search remains separate.
- Ordinary generated large-text opens avoid redundant DOM projection/hydration only after exact flat projection and adopted-node identity checks. Imported rich HTML keeps detached parsing and per-node imports (no browser argument-count ceiling); rich hydration uses a single candidate selector before its existing scoped handlers.
- Private headless regression against the supplied 3.49 MB SmSurface rich HTML on exact loaded material: previous substring occurrences 'a' 49,215 and 'i' 48,430, now respectively 1,355 and 424 whole-word matches. Repeating 'i' retained all 424 hits with zero split/Range/clear operations and unchanged text. Actual Windows Edge paint/responsiveness remains to be validated; the private source fixture is not in this release.

### Three-character minimum for automatic double-click highlighting
- Following Jayanta's suggestion, both web editors now decline a document-wide double-click search for a token under three Unicode characters before planning, DOM mutations, or VS Code dirty notifications. Ordinary selection, explicit search-box regex/literal searches and format tools are unchanged.
- Inspection found the native default double-click still accepted short tokens, so its default editor and result-window bindings now pass the same minimum. The explicit native force-highlight command retains its existing behavior; normal search boxes are unchanged. Web handler and native Text-model regression tests verify the threshold and no scan/dirty for short tokens.

### Offline HTML note batch: immutable original source indices
- New local-only `spectral-html-note-batch-export.cjs` uses a closed strict JSON note plan (1–32, 1 MiB, unique IDs, exact source index and explicit before/after-rich affinity). All cuts resolve against one immutable source and editor snapshot; output is assembled in cut order with manifest ordering at equal cuts. Physical UTF-8 BOM/CRLF bytes are preserved, with BOM omitted from logical source indices. Existing raw editor fragments and literal outer metadata/shell bytes are verified by independent inverse, exact source projection, and old/new identity and inventory checks.
- Preview is read-only. Explicit hash/identity/plan/destination-bound approval publishes only a new isolated pair and receipt using the existing exclusive safe publisher; no canonical writes, arbitrary HTML, remote capability or evaluator. Legacy projection ambiguities or source >500,000 UTF-16 units refuse. Existing active shell is inherited, never executed or sanitized. Four AI workflow guides explain same-line nonmonotone and equal-cut insertions across SIP, offline HTML and HLT; explicit local legacy indices remain current-rich rather than immutable source.

### Large exact offline source note batches
- The new local-only note planner resolves only the requested source rows and scalar columns, infers physical byte offsets by disjoint ordered slices, certifies monotone child projection intervals once per visited parent, then inspects only children touching each target. Repeated cuts in an exact literal text node reuse the verified identity/hash; entities, normalized line breaks and non-identical literal nodes retain the existing lexical decoder. The default/live SIP anchor resolver and its 500,000-unit cap remain unchanged. Offline exact sources now use the existing two-million-UTF-16-unit semantic bound (2 MiB source/8 MiB HTML byte caps, original input and output proof unchanged).
- Compact and established boundary rules compared over every cut on fixed and randomized rich structures; source coordinates compared to the existing small-source oracle across 100 mixed-EOL/Unicode fixtures. A 35,000-line generated exact pair and 32 distributed/equal-cut notes pass the same full inverse/inventory checks, and a long exact literal node can handle repeated cuts without weakening the legacy work budget.
- Private headless diagnostic constructed a synthetic exact rich companion from authorized SmSurface.cpp (1,626,281 bytes, 35,386 logical rows by newline split, 12 synthetic existing notes), then inserted 32 nonmonotone notes with independent byte/source/markup inverse proof. Separately supplied real HTML differs from the source metadata and raw projection; it is correctly refused, not falsely matched or repaired. Private source/HTML not in releases. This is a local headless planner test, not native browser timing.

### Explicit legacy note-only offline mode
- Exact raw source/editor projection remains default; `--legacy` explicitly allows the existing conservative normalized-origin planner only when the physical source bytes exactly match saved companion metadata, normalized projection and old rich inventory verify, and every requested source boundary has a unique safe origin. The bound 500,000-unit legacy route is separate from the compact exact route. Hidden/ambiguous whitespace, stale metadata or a visible transport BOM refuse; no raw layout changes, and output source is byte-identical. Approval binds the route; receipt reports exactEditorProjection=false and rawEditorProjectionUnchanged=true rather than pretending legacy text is exact.
- Real shipped k-d tree walkthrough with pre-existing normalized layout: four nonmonotone/same-cut notes, all 483 existing inventory records preserved and exact original companion recovered by removing only the new buttons; actual CLI no-write preview, explicit approval, new-only publication and ambiguous first-position refusal tested.

### Typed mixed offline HTML note and static diagram batches
- Separate `spectral-html-annotation-batch-export.cjs` with closed `spectral-html-annotation-batch-v1` data-only plan (notes and canonical static SVG, explicit unique IDs, original source index/affinity, literal note bodies or SVG and required alt). The note-only command remains note-only. The existing static SVG validator forbids scripts/events, external resources, foreignObject, general CSS/HTML and unsupported geometry; exact compact and explicitly unique legacy modes share the existing source-neutral codecs. Aggregate markup bounded. Mixed approval/receipt formats distinct; exact original source+plan+companion identity, new-only safe publication, untouched original records/HTML shell and full inverse remain mandatory.
- Eight registered actual-code cases: mixed nonmonotone/equal cuts with prior SVG and native note, strict schema and old command refusal, unsafe static SVG rejection, real legacy k-d tree mixed placement and inverse, actual isolated CLI and stale/mid-publication rollback, both documented JSON examples executed end-to-end, large exact 32 mixed inserts. Direct HTML guide contains a worked mixed manifest and invocation; the live SIP guide points to it as local-only, not a listener capability.

### Typed offline multimedia annotation batches and review integration
- The separate mixed annotation CLI now supports the existing closed styled-text compiler and independently validated inline static PNG / canonical PCM16 WAV, in addition to notes and static SVG. Explicit typed style and literal Base64 asset+SHA with nonempty alt; no staged tokens, paths, arbitrary markup, external resources, autoplay/loop or remote grants. Exact and uniquely mapped legacy routes share the validated codecs; canonical media markup proof, source unchanged/full inverse and original inventory checks retained. PNG decoded-pixel validation/re-encoding plus bounded aggregate pixel count and PCM exact samples/format/duration limits are checked. Receipt exposes kind, original and canonical asset digests/dimensions/PCM metadata and literal styled explanation evidence.
- Six new focused multimedia cases verify same-line mixed order, literal styled text, negative malformed and unsafe media/style cases, PNG ancillary-stripped canonical identity and aggregate pixel overload, actual old k-d tree mixed media, actual shipped multimedia guide example executed end-to-end, and actual approved CLI plus saved-pair visual diff: no source hunks, prior rich note unchanged, note popup data, static SVG/styled SVG, raster thumbnail and bounded PCM waveform available. Four AI guides synchronized with literal example assets and client preparation.
- Optional real-browser smoke now explicitly checks the three-character double-click threshold in both web editors and standalone repeated large exact spans reuse identity, rather than only calling the underlying search helper. Native browser execution remains blocked on this Linux cloud by the missing underlying Chromium executable; Windows/Edge must still be retested physically.

### AI/human multimedia authoring-to-merge showcase and exact interior line rebase
- A narrow fallback to the existing reversible literal source rebase now handles a uniquely identified complete visible literal line block inserted/deleted at an interior root row cut immediately after a plain BR and before literal text. Requires exact EOL-normalized raw source, unique physical source insertion/deletion, identical before/after-rich cut, exact literal LF bytes/inventory, independent reverse restoring the original HTML. No leading/trailing document boundary, wrapper/style inheritance, structural BR deletion, hidden whitespace, ambiguous repeated lines, rich anchors or active delimiter crossing. Existing legacy/default rebase behavior unchanged.
- Real end-to-end synthetic showcase exercises actual offline typed authoring and human literal source insertion/new note, then combined three-way preview and separate approved export. Human source exact, original and human notes plus AI note/static SVG/styled SVG/PNG/PCM WAV payloads unchanged, origin side/identity proofs retained. New bundled `spectral_diff_demo_ai_human` base/left/right exact conventional pairs, deterministic generator/check, README, **AI walkthrough and human code edit** option in existing Spectral showcase menu and fixed isolated Windows launcher `launch_spectral_vscode_ai_human.bat`. Fixed bundled folder and trust gates preserved. Six focused actual-code cases added (five source+combined/CLI and one showcase host model), all existing refusal/whole-line rebase and showcase tests retained; native Windows UI still separate.

- Adversarial raw mixed-CR/LF uniqueness audit (10,000 synthetic line blocks) identified an alternate-cut case where one candidate's content was ineligible. The line fallback now determines uniqueness across all explanatory physical row cuts before filtering allowed literals, and refuses CRLF coalescence/splits. Explicit regression reproduces the ambiguity without guessing. The initial pre-hardening candidate was superseded before certification.

### Native HLTdiff AI/human walkthrough showcase (1 January 2027)
- Independent native counterpart to the VS Code showcase in `development_tools/JMWrap/hltdiff_demo_ai_human`. Synthetic JavaScript input guard edited by the human; source unchanged on the AI branch, with a pre-existing note and true typed offline batch note/PNG/note additions. Readable 460×140 PNG shows the tax/gross/rounding flow. No SVG or executable hooks, no source or rich input overwritten.
- New Windows and shell launchers set the base/left/right HLT inputs and a distinct output path. Expected review: actual left/human source with exact original, human and both AI notes plus one PNG. Native output carries those five items once. Explicit native-editor rich Save can create the suffixless source in a fresh mirror.
- The actual headless HLTdiff semantic test now verifies the seven deterministic fixture files through the shipped offline batch CLI, actual normal diff projections against the ancestor, actual ancestor default choices (L then R), actual guarded HLT merge publication, exact output source/atoms, native-model restore and four note callbacks. 202 assertions passed locally. Native layout and Windows launcher still need physical verification.

### Portable exact-pair read-back verification
- In standalone `spectralMultiCursor.html`, **Source file → Verify downloaded pair (ZIP)** now reads a previously produced deterministic two-member stored ZIP locally. It independently validates bounded names, CRC, lengths, exact source UTF-8, byte-identical writer framing/metadata/central directory and no trailing records; no general archive extraction, paths, decompression, network or writes.
- Pure inverse returns source bytes and unframed rich fragment only after a full deterministic rebuild byte comparison. It explicitly does not claim a DOM projection proof. The browser then independently projects a detached inert template (no live document adoption, styling, event handlers or resource activation), and compares exact logical source against the original UTF-8 bytes. This is read-only verification, not approval to load active HTML. Current rich draft, source binding, history, filename and all original files remain unchanged.
- Four new registered cases include leading BOM/mixed EOL/no final newline, name/framing/style preservation, every single-byte mutation of a real archive, repaired-CRC stale metadata, valid canonical archive with wrong source projection, busy read guard and live draft identity checks; 35,386 synthetic source rows + 15 rich notes verified by actual reader and existing semantic projection. Optional real browser smoke uses actual downloaded pair, wrong projection and inert authored-handler test; physical Edge/VS Code remains separate.

### Portable verified-pair opening: closed source + native notes

- Standalone **Source file → Open verified pair (ZIP)** is distinct from read-only **Verify downloaded pair (ZIP)**. It accepts the exact writer-owned ZIP and verifies independent detached source projection, default editor wrapper, only the identical local base CSS (or no archived CSS), and closed top-level literal source, plain BR and native note carriers. The note payload is canonical bounded Base64 UTF-8, optional generated unique ID, fixed native note semantics; foreign namespaces, arbitrary handlers, style overrides, images/links/SVG/audio, unsupported rich layouts and outer interface ID collisions refuse the entire opening, never discard material. The original handler spelling is not copied: reconstructed notes receive the trusted local callback as a function.
- Explicit confirmation, actual editor mutation history and identity/appearance/binding guards before adoption. Reconstruct fresh typed detached nodes and compare exact source and ordered note material/positions before and after actual live placement. Retain original live node identities for rollback, restore binding, source name, style/CSS, cursor/history/recovery and selection on failure. Prior rich/source recovery retains original exact bytes, verified edited source when possible and previous rich/CSS draft. No file on disk is changed.
- Seven added registered cases from the prior certified read-back: closed descriptor/appearance/hostile data and 35,386-row/15-note independent positions; actual picker adoption, exact reexport and note callback; unsupported material, collision, stale epoch and cancel; late failure rollback including source binding/style/history/selection. Optional real browser check extended native adopted note and original rich draft recovery. Native GUI verification remains separate.

### Portable closed AI note and static diagram pair opening
- Extended the guarded standalone opener to canonical typed static SVG (including the fixed styled-explanation compiler's SVG output) only. The exact shared SVG parser now exposes the validated canonical tree, while existing recognition semantics are unchanged. Reconstruct via existing safe SVG namespace constructor, independently compare exact serialization and ordered annotation ID/position before and after placement, reject external resources/events/unknown SVG/CSS instead of activating or losing them. Shared bounds include 16 diagrams and 1 MiB aggregate canonical SVG markup; cross-note/diagram ID collisions and UI collisions refuse. Broader user-authored SVG, PNG/audio, custom style and arbitrary markup are not yet authorized by the narrow opener.
- Extended closed native notes to canonical typed note IDs with explicit button type, and retain literal whole-source and anchor-context declarations using the same factored grammar as host evidence inspection. These declarations remain advisory, not authenticated or refreshed. Exact payload/IDs/context/position, note handler and previous-draft recovery verified by actual headless portable controller.
- Actual offline typed batch engine generates an AI note and static diagram plus a styled explanation SVG into a portable default source companion with an existing human contextual note. Actual reconstructed pair opens and reexports the same rich fragment with source exact, both context strings and all material identities retained. Additional adversarial tests for active and noncanonical SVG, typed-note context syntax, cross-type identity collisions and aggregate limits. Optional real browser smoke extends canonical diagrams, typed context and active SVG refusal; native Windows/Edge remains separate.

### Portable conventional two-file verified opening
- **Source file → Open source + HTML companion (2 files)** accepts two conventional names in either selection order, requires exact bounded UTF-8 source and canonical portable writer-owned companion envelope/metadata derived independently from raw source. Refuses stale mismatched source, incorrect names, arbitrary shells and malformed bytes. No ZIP repack required. Uses the same detached projection, closed notes/static SVG typed reconstruction, epoch guards, explicit confirmation, previous recovery and exact rollback as the verified ZIP opener. Direct document evidence does not claim ZIP integrity; archive input still independently verifies every ZIP byte.
- Actual typed offline AI note + canonical diagram + styled explanation with a prior contextual note is opened directly from the original source and emitted HTML companion, then reexported with exact source bytes and same fragment. Tests cover exact BOM/CRLF/name, stale raw source and extra shell, wrong chooser names, reversed picker order and old binding intact on refusal. Optional native browser direct file smoke extended. AI HTML skill guide updated.

### Portable closed canonical PNG and PCM audio opening
- Extended the exact conventional/ZIP pair opener to the fixed typed static raster and PCM audio carriers. Shared data-only inverse requires exact canonical markup/IDs/payload and no other attributes (no external sources, handlers, extra child media, autoplay or loop). PNG structural proof checks signature, one IHDR/IDAT/IEND, CRC, bounded RGB/RGBA dimensions and canonical Base64. In standalone, **before constructing any live image**, a separate bounded native deflate stream fed in small chunks verifies exact decoded stride × height and allowed scanline filters; overlong output, invalid filter, truncation, trailing compressed junk, missing API and malformed PNG all refuse. Image plans require this independent proof before construction. Caps: eight images, aggregate 3M pixels/2 MiB raster; eight PCM clips, 60 seconds/2 MiB total audio. PCM inverse independently proves fixed RIFF 16-bit header/alignment/length/rate/channel/sample count and manual-only controls. Cross-kind duplicate/external ID collisions and exact ordered material source proofs retained.
- Actual offline mixed AI annotation batch (native human contextual note, AI note, static SVG, styled SVG, canonical PNG and synthetic PCM format-test clip) opens both verified ZIP and direct conventional source+HTML, and reexports exact raw source and entire canonical rich fragment. Headless controller refuses invalid PNG decoded filter before replacement confirmation; media verification awaits stale-generation guard so even edits undone to identical bytes cannot authorize replacement. Native optional smoke uses actual 1×1 PNG decode and manual PCM controls/paused state + reexport. Native browser/Windows still not verified.

### Portable closed inline highlighting and passive references
- Portable guarded ZIP/conventional opener now also reconstructs bounded ordinary nested source formatting: span (known highlight1–7 classes), bold/italic/underline/basic semantic inline tags and normal DIV/P source blocks with independently verified newline projection. Bounded exact inline declarations cover literal foreground/background colors, common local font lists and bounded absolute font sizes/weights, decoration and white-space/vertical-align presentation; no stylesheet imports, remote URLs, arbitrary variables, positioning, hidden content, active attributes or unsafe relative font-size stacking. Strict optional root style is verified from canonical default wrapper and applied only after confirmation; existing trusted local base CSS remains unchanged. Note presentation also preserves the same closed style grammar. Exact ordered open/close style structure, literal attributes, source and all annotation IDs/positions checked pre/live/post-reset.
- Canonical typed passive HTTPS/editor-ID references are recreated by the existing closed constructor: no author handlers, href navigation or remote fetch. Ordinary safe inline target IDs and note/diagram/media/link IDs share one collision namespace, including outside the editor. Whole unsupported layout/style/refusal and recovery/rollback safeguards unchanged.
- Actual direct conventional file opening of nested highlighted source, root style, styled note and canonical local passive reference to a source span; source bytes incl CRLF and entire fragment/appearance exact on reexport. Injected CSS URL/hidden/position/unsafe relative size/duplicate declarations, invalid classes, deep nesting, active link, duplicate source IDs and outer collision refuse. Optional native real DOM formatting and reference inspection smoke extended. Native GUI unverified.

### Portable exact material comparison for large highlighted source
- The guarded pair opening's detached/live ordered material verification now compares closed verified plans field by field, rather than serializing source text and several MiB of rich markup to paired JSON strings repeatedly. Exact source, text/BR, open/close tag and literal attrs, note ID/payload/context/style (excluding only fixed native callback spelling), and SVG/PNG/PCM/passive-reference markup/IDs and positions still compare. No material hash shortcut or weakened identity check. Generic native highlight class also supported, matching the actual editor's existing highlighting operation.
- Private authorized SmSurface.cpp raw-source diagnostic (1,626,281 bytes, 35,386 logical rows) with independently constructed synthetic exact 579 highlight spans / 67,057 material atoms: interleaved 15-iteration Node headless median exact comparison 29.56 ms → 1.05 ms (~28×), avoids 4,485,454 temporary UTF-16 serialization units per comparison. This is comparison-only, not browser UI timing. Actual supplied private HTML lexical scan found 35,385 BR,629 RGB-background spans and four generic highlight classes. The separately supplied HTML metadata and plain file differ by four transport bytes, so no automatic source binding or silent repair was attempted. Private fixture not in release.

### 2027-01-01: portable native-pair interoperability and dense search safety
The independently selected source + ordinary native VS Code HTML companion
can now open via the portable verified-pair command. The original/current
native shell is checked in full (apart from validated filename fields and
shell EOL transport) with local Web Crypto; exact native metadata, detached
parser round-trip, closed rich-material proof and guarded adoption are
required. No archived scripts, stylesheet or URI is activated; stale pairs
are refused. Verified 1,360 web cases and 102 Linux core groups, optional
native Windows/Edge/Tk verification pending.

Both browser editors now cap a persistent highlight operation at 16,000
actual text pieces across source, formatted boundaries and visible SVG
labels. Dense searches with the result listing enabled offer a temporary
preview of up to 200 complete single-node matches, scoped to the precise
current editor revision, without persistent colouring. With results off
they refuse visibly before changing material. Ordinary short explicit
regexes remain supported and normal-sized searches retain persistent
formatting. Arbitrary regex runtime is a separate concern. See Windows
smoke steps; native desktop responsiveness is not inferred from headless
tests.

### 2027-01-01: native Tk dense search parity
Native search boxes now plan actual Tk search/count spans and context/selection
constraints before configuring/removing rich tags or creating ordinary results.
More than 16,000 native result ranges opens a separate bounded temporary list
of up to 200 exact original matches; the previous persistent styles, history,
result document and source are not changed. Selecting a temporary row requires
the original exact source/embedded-location/widget/generation proof; no batch
note or colour actions are present. Native double-click likewise preflights the
whole bounded plan before configuring the tag and keeps bounded application
batches for ordinary matches. Failed preflight never applies partial colour.
Native GUI testing remains separate from the headless Text count models.

### 2027-01-01: HLTdiff bounded inline detail and alignment padding
Ordinary inline recursive and byte comparison retain their exact algorithms.
Oversized lines or aggregate fine-work budgets switch to a labelled
conservative changed middle between proven equal edges, not an inferred
merge decision. Identical long lines skip the recursive search. Byte mode
also fixes the previously missed unmatched tail when a shorter prefix
compared equal. Visual alignment inserts are now batched in at most 512
rows per widget call; exact tagged-row count and raw source/merge exclusion
are unchanged. In synthetic Tcl algorithm tests 1,000 ordinary comparisons
matched the prior implementation, and a 4,001-character single-middle-edit
line retained identical spans (127.446 ms old / 0.044 ms bounded median,
algorithm only). Actual native Windows rendering is still to be checked.

### 2027-01-01: complete paged temporary literal navigation
For dense literal alphanumeric/underscore search-box terms in both browser
editors, a shared bounded compact index consumes the editors' existing exact
search streams (including independent visible diagram labels). Node data is
stored once per matching part with compact ordered offsets; only 200 visible
rows/snippets and the one explicitly selected native Range are produced.
Page/First/Last navigation and selection require the original editor epoch
and result session. Multi-node matches are not silently advertised as
whole one-node hits; the omission count is visible. Bounded or unsupported
indices retain an explicitly partial or first-200 preview. The persistent
colour cap and normal regex behavior are unchanged. No source or rich
material is written and no user query is sent outside the editor.

### 2027-01-01: native Tk temporary literal paging parity
Native unrestricted ASCII literal dense searches with empty contexts now
retain up to 100,000 exact native Tk Text search/count coordinates, rather
than stopping at the first 200. The separate temporary list renders only
200 snippets per page with First/Previous/Next/Last navigation. It rechecks
the exact current source, glyph layout, document generation and widget
identity before both page publication and row selection; stale or failed
pages revoke navigation proof. Regexp-metacharacter, restricted selection
and contextual dense searches retain the explicitly limited first 200.
No source, persistent tags, normal search history or batch note action is
changed. Physical Tk paint timing remains separate from the headless model.

### 2027-01-01: portable rich-first opening
The standalone browser editor can open a known canonical Spectral source.html
without a separate source file. It explicitly labels HTML-declared source rather
than claiming independent file verification. Exact metadata, detached source
projection, canonical closed rich material and appearance are checked before
adoption. An independent source/companion mismatch remains a refusal, not an
implicit fallback to metadata. Preserve the prior draft and source provenance;
downloads create a new exact source or pair, and changed source requires review.
The 14:09 cloud certificate covered 1,371 web cases and 103 Linux core groups.

### 2027-01-01: cancellable explicit regex searches
The seven explicit search boxes in both web editors now route arbitrary regex
patterns to a short-lived local Blob worker. A newer search cancels the old
worker; a two-second host timer terminates it, including catastrophic
backtracking. The worker receives bounded literal text streams and returns
nonempty UTF-16 offset pairs, never executable commands or DOM references.
Before adopting results, the editor rechecks current generation, epoch,
document, input options, and exact ordered stream/node/offset identity. Zero
width matches are skipped by native matchAll advancement. The host never
reruns that arbitrary regex after worker completion. All work remains local.
Simple ASCII identifiers and double-click word highlighting retain their
existing synchronous bounded literal paths and dense paged results. A worker
timeout, unavailable worker, invalid pattern, oversized snapshot or scan limit
does not colour anything or replace prior results. This change is specifically
for Enter in explicit search boxes; other regex entry points, including
substitution, multi-regex commands, note search, and native Tcl/Tk regex,
are not yet covered by this worker. Native Edge and VS Code webview smoke
tests remain necessary.

### 2027-01-01: cancellable interactive Highlight and Multi-Regex popups
Both web editors now route the interactive single Highlight and Multi-Regex
popups through the same bounded worker used by search boxes. Command flags
are passed directly rather than temporarily toggling the case checkbox.
The portable interactive popup now honours advertised explicit flags, retaining
its historical global and multiline defaults. A shared parser accepts earlier
colour prefix/suffix and /pattern/flags notation. Batches are limited to 32
patterns and 16 KiB input, with a ten-second scheduling budget (an already
running query can finish or time out). Each completed query is applied in
order; before starting another, the operation checks its own exact post-adoption
epoch, document and options. It yields between patterns so user edits or a
new search cancel obsolete work. A timeout or stale action stops the batch,
with completed and refused counts, preserving already applied colour; a
malformed or too-dense pattern is separately reported. Deep or oversized
worker snapshots refuse before evaluation. Portable counts describe native
highlight results, which can split one match across source text nodes.
Local programmatic legacy hl() and runMultiRegexHighlight() retain synchronous
compatibility; the interactive popups use the safe route. Substitution, note
search, native Tk regex, and other script commands are not yet isolated.

### 2027-01-01: locate an exact selected source conflict in the merged layout
The verified VS Code rich merge layout can now navigate a current source
choice directly into the ancestor/merged output row, rather than only
showing its conflicting branch marker. The host independently recomputes
all source conflict groups and choices against the six original file
snapshots, replays all accepted edits including independent changes, and
requires byte-exact equality with the verified combined source. An output
button is present only when one local selected edit has precisely the
same raw before/after ranges and hashes as one displayed global hunk, and
both rendered source cues are placed. Earlier independent shifts,
insertions, deletions and Unicode scalar offsets are accounted for; repeated
text, coalesced or multi-hunk changes and ambiguous boundaries cannot
fabricate a location. An exact retained ancestor source choice can state
that no changed output marker exists. This is display navigation only,
never a merge choice, write, export or new authority. Existing anonymous
note-slot location proof is unchanged. Stable-ID rich selected output
location is separate subsequent work.

### 2027-01-01: exact ordinary code rebasing beside escaped HTML entities
Combined review previously refused an otherwise ordinary C++ identifier edit
if the same serialized visible text node contained an unrelated escaped
operator. The new fallback independently verifies the entire decoded node,
then maps ordinary literal runs separated by unchanged entities, CR/LF,
invisible characters and scalar barriers. It is used only for non-newline
source hunks when the original whole-node map cannot locate the edit.
Insertions must lie strictly inside a run; replacements must be wholly
literal, and the actual source ranges must have exact contiguous origins.
Both the forward and reverse transformations must preserve rich inventory,
exact source authority and the original serialized companion. The default
map and LF-splice rules remain unchanged. Unsupported entities, ambiguous
cuts and over-budget maps refuse. No general HTML rewriting or source
normalization is authorized. Private synthetic comparisons of the supplied
large C++ source now combine successfully with both escaped per-line BR and
one long literal text-node layouts; visual navigation is available for the
verified per-line stop, but not claimed for the latter large-node layout.

### 2027-01-01: exact selected rich annotation navigation in merged layout
After resolving an ordinary competing stable-ID annotation, the visual merge
review can now locate the exact selected annotation in the ancestor/merged
row. A bounded, body-free navigation receipt is constructed from the complete
mechanical annotation provenance (not its truncated display). It binds the
selected explicit origin, all three original alternative hashes and ordinals,
actual output ordinal, choice manifest and whole output evidence. The original
provenance digest, source bytes, companion and export approval semantics are
unchanged. The host verifies the original snapshots, rebasing/context and
current choice evidence and requires unique typed visual records and a unique
paired stop. An independent inserted annotation can shift the output ordinal
without confusing it with the selected original ordinal. A retained ancestor
without a changed marker is stated only with complete unambiguous visual
evidence; if its anchor shifted, its exact changed stop can be located.
Ordinary anonymous, absent/deleted, ordered, mixed or ambiguous selections do
not gain this stable-ID location grant. Navigation only; no file is saved.

### 2027-01-01: exact interior visual markers in legacy trimmed HTML
A large saved plain literal editor fragment can lose surrounding whitespace
under the existing legacy unframed extraction (for example one terminal LF
from a CRLF source). Previously the exact read-only visual locator required
the entire physical source after EOL normalization, while the older
insertion-oriented fallback had a much smaller coordinate budget. This
prevented visual source cues and linked scroll hints even when a combined
preview had already verified exact source. The new read-only path requires
the independently verified raw and typed text ranges to match the exact
complete source interior after EOL normalization and surrounding-whitespace
trim only. Raw offsets account for physical CRLF and the exact retained
prefix; cuts touching hidden leading/trailing material, split scalars or
CRLF, hidden nodes and internal normalized losses remain unplaceable.
Existing exact raw mode is unchanged, and the SIP insertion limit and
source authority are not widened. A source hunk in the user's large C++
synthetic unframed literal companion now locates in both branch and merged
views with exact scroll hints, without rewriting the companion.

### 2027-01-01: cancellable interactive source-only regex cursors
Both web editors now route Find/Replace's **Place cursors only** mode to
the shared closed local worker, including zero-width patterns. Retains the
established scalar-aware cursor advancement and same literal/regex/case
semantics; source bound 2 MiB, pattern 4,096 units and 2,000 match positions,
with a two-second timeout that destroys the worker. Search/highlight limits
are unchanged. The result is validated, and exact current source text,
ordinary text-node identities/ranges/full contents, eligibility, document
epoch, generation, previous cursor positions and dialog options are checked
again before placement. New searches, edits, input changes and closing the
dialog cannot adopt delayed old results. Existing cursors remain on invalid,
timeout, unavailable, stale or failed placement. No protected SVG, note,
link or other rich control is an editable cursor target; source projection
is independently checked after placement. Success alone closes the current
dialog. The existing synchronous local script helper stays compatible;
arbitrary user pattern execution in this interactive cursor route is no
longer on the UI thread. Interactive replacement/substitution is separate
and not claimed to be migrated in this pass.

### 2027-01-01: guarded interactive Replace All in both web editors
The ordinary Find/Replace dialog now prepares replacements in the fixed
local worker rather than using the old text-node sweep (which could reach
diagram labels and native rich controls). Only complete, independently
verified editable source text-node spans are target streams; protected
rich atoms, hyperlinks, noneditable nodes, and partially projected spans
are not eligible. Retains per-text-node replacement semantics, literal
or regex and case options, and standard JS replacement references.
Worker input is bounded to 2 MiB source, 100,000 streams, 4,096 pattern
and replacement units, 16,000 matches, 4 MiB cumulative expansion, and
the existing two-second deadline. Invalid boundaries/Unicode, excess
expansion or stale/cancelled requests refuse before mutation.
The host verifies exact current source, text-node identity/ranges/values,
eligible spans, full HTML, dialog and generation. It independently replays
the returned bounded edits, proves the complete detached source and rich
HTML and inert round-trip, then edits only the intended live text nodes.
Exact before/after verification and rollback are required. One undo
snapshot is recorded only on success; unchanged/no-hit requests do not
dirty or save the document. The prior local scripting helpers and the
separate Substitute popup remain unchanged; their migration is future
work, not included in the interactive Find/Replace guarantee.

### 2027-01-01: guarded interactive line-range Substitute
Both web editors now use the guarded source-only replacement transaction
for the actual Substitute popup. The range is inclusive 1-based structural
source rows, with exact raw CR/LF separators and no leading/trailing trim.
A blank first line means all source; a blank last line means the first
selected row; invalid or reversed row numbers are refused. Per eligible
source node, only the intersecting literal slice is sent to the worker and
only that slice may change. Protected rich/control/link material and
partially projected nodes remain excluded. Preserves Substitute's existing
numeric-capture grammar ($$, $&, $0..$99, missing capture empty) and
documented flags (g supplied; s is its legacy case-sensitive notation),
not the separate standard JS Find/Replace string grammar. The fixed worker
shares time/match/input/expansion/Unicode bounds with Replace All. Exact
source replay, detached proof, current document and popup ownership,
live proof/rollback and one undo are inherited. A newer popup or search,
file switch or editor change retires a pending result. Legacy synchronous
local scripting sub/fsub helpers are unchanged.
