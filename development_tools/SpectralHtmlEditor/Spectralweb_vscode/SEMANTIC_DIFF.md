# Native Spectral HTML semantic diff — first read-only implementation

The editor div is the rich document. A conventional line diff of complete companion HTML can confuse source code changes with annotation markup, SVG geometry, embedded media and application-shell changes. The new Node CLI `spectral-diff.cjs` compares the editor fragments as bounded, inert data. It does not evaluate HTML/scripts, fetch resources, invoke the command server, save files or attempt a merge.

## Usage (Node, no npm dependencies)

From the active Spectralweb_vscode directory:

```text
node spectral-diff.cjs old.js.html new.js.html
node spectral-diff.cjs old.js.html new.js.html --left-source old.js --right-source new.js
node spectral-diff.cjs old.js.html new.js.html --left-source old.js --right-source new.js --json
```

Add `--exit-code` for automation: 0 if verified and no source/editor markup differences, 1 when a verified comparison finds changes, 2 if source/projection/inventory verification is incomplete or an input/analysis error occurs. Without `--exit-code`, a successfully parsed comparison returns 0 even with changes, and prints explicit diagnostic warnings; unavailable analysis returns 2.

Use both authoritative plain source files to compare **exact supplied UTF-8 bytes**, including CRLF, BOM, tabs, blank lines and missing final newline. Otherwise the tool uses the saved companion metadata's declared text when present, or only the renderer projection when absent; these are explicitly different confidence levels, not proof of disk source. Metadata that disagrees with supplied source is flagged. The source diff includes hashes and bounded edit hunks; an over-budget diff still reports differing hashes.

## What is compared

- **Source:** exact supplied file bytes or declared text, kept separate from rich changes. UTF-16 edit offsets include bounded deleted/inserted text and hashes; there is no automatic replacement.
- **Annotations:** typed inventory for notes, SVG, images, audio/video, attachments, links and other source-neutral media; visible formatting is recorded separately from the underlying code text. Stable IDs, unique exact subtree/content/anchor/context matches and semantic hashes identify changes. Attribute order/quote-only serialization changes are reported independently. Changed source context or anchor on a retained annotation is a review flag, not a claim its meaning remains correct.
- **Structure/opaque material:** source wrapper/line IDs and block structure, unknown/opaque content and comments are recorded rather than discarded. The tool compares semantic attributes of source-visible containers, not their entire source text as a rich change. Omitted rich subtrees are represented atomically (e.g. SVG) with raw and semantic hashes; note previews are bounded literal text, not executed. The JSON includes exact raw editor-fragment ranges/hashes (UTF-16 offsets) and bounded attribute deltas; media/base64 payloads are represented by hashes and sizes, not dumped. The semantic tool does not assert that every arbitrary HTML construct is safe to execute.
- **Order and ambiguity:** relative order changes for matched zero-source-width items at the same boundary are distinct from source changes; added unrelated items do not falsely mark order changes. Duplicate IDs and indistinguishable anonymous anchors are flagged. Do not infer arbitrary identity or perform a merge in ambiguous groups.

The JSON contains projected line/column positions in UTF-16 code units, source range estimates in UTF-16 offsets only when authoritative/declared projection agrees, Unicode scalar source locations for uniquely mapped boundaries, and exact UTF-8 byte-range bounds when actual source files were supplied. Hidden whitespace may make a boundary non-unique; do not treat the displayed projected index as an exact compiler-source position. Anchor/context/order counts are overlapping review flags. A raw editor markup change with no classified source/rich change is still reported.

## Real walkthrough fixture

The supplied kdtree.js.html has 483 bounded inventory records, including all 24 note buttons and 21 SVGs; its normalization matches the authoritative source. A disposable test changes one note payload and one SVG width without changing source: the CLI reports source unchanged, 481 unchanged inventory records, exactly two independently classified rich modifications and no ambiguous groups. The SVG width delta and old/new note previews are visible. Another test compares a real smart-reopened changed source line; the tool retains L4 identity, all notes/SVGs, and reports source change separately, flagging relevant annotation context rather than incorrectly reporting deleted notes.

## Limits and next work

This is a strict balanced lexical structural analysis, not a complete browser HTML parser, DOM error-repair implementation, CSS interpretation or security sanitizer. Unknown/unsupported structures, malformed nesting/entities and unverified projections produce marked partial or unavailable results. Source file and editor fragment sizes, nesting and detailed edit work are bounded. No parser output itself authorizes a source edit. The tool does not generate a merged document or overwrite inputs. Next: semantic three-way classification and explicit conflicts, conflict-preview UI, verified roundtrip merge, preserved opaque tokens and reanchoring. The existing reconciliation review report remains the separate user-facing smart-reopen mechanism.

Test: `node test/run-tests.js` from this directory includes semantic inventory/diff and disposable CLI cases; `python test/audit-semantic-diff.py` is an independent optional lxml fixture audit. The full repository test is `node check-spectral.cjs` from the extracted snapshot root.

## Three-way merge planning (preview only)

Run from this extension directory:

```sh
node spectral-merge-plan.cjs base.js.html left.js.html right.js.html \
  --base-source base.js --left-source left.js --right-source right.js --json
```

The three companions must represent a common ancestor and two branches
of that document. Supply the three actual compiler-visible UTF-8 source
files for byte-level evidence (metadata alone is not sufficient). Paths
can be arbitrarily named; the tool never discovers or writes a companion.
Omit `--json` for a concise human-readable report. Exit 0 means a reviewable
plan, 1 means detected conflicts, 2 means analysis unavailable or invalid
input. Exit 0 is **not** permission to commit; the plan always has
`mergeReady: false`.

* **Source:** independent base-relative edit scripts are replay-checked
  against both branches. Identical edits coalesce; disjoint replacements
  and insertions form a speculative source-only candidate. Competing edits
  to an overlapping base range, including insertions sharing a point or
  touching a replacement boundary, are flagged. No conflict markers enter
  compiler-visible source. Candidate text, SHA-256 and byte count are in
  JSON only when all supplied source bytes are verified and no source
  overlap was found. It retains untouched raw whitespace, line endings,
  BOM and Unicode. Offsets are UTF-16; snippets are bounded and hashes
  identify complete edit payloads. Repeated source text can have multiple
  equally valid edit scripts; a candidate is not a proof of intent.
* **Rich layer:** independently identify each branch's records against
  the same base; unchanged identities are included internally. A decision
  reports base/left/right fragment digests, raw editor ranges, anchors,
  matching method and bounded previews. Independent changes to distinct
  stable note records can be compatible; different edits to the same
  record, deletion versus editing, competing additions and ambiguous
  identity must be resolved explicitly. Identical edits or additions are
  recognized (new placement still needs review). Changed source context,
  weak identity, structural/nested/opaque markup and reordered annotations
  require review. Additions are compared at branch-local offsets, not
  proven common-ancestor locations; even disjoint additions require
  placement verification. Conflict counts are record decisions, not a
  count of independent conflict regions. Duplicate IDs and unverified
  source projections generate diagnostics.
* **Safety:** no automatic HTML assembly, sanitizer, execution, network,
  file modification or approval workflow yet. Even compatible annotation
  records may interact through nesting, wrapper or ordering changes.
  A source candidate can be available even when rich analysis is
  unavailable or conflicts; it is never a merged companion. Unknown
  markup, stale metadata, incomplete projections and ambiguous records
  retain the original inputs for manual review. The next development
  stage must construct a separately verified, non-destructive preview,
  account for raw markup not represented by the inventory, and provide
  explicit conflict choices before any write is offered.

For example, if one branch changes `this.left = null;` to
`this.left = undefined;` and the other edits the accompanying walkthrough
note, the code edit and rich note change are shown as separate choices;
the note is not silently discarded or assumed valid for the new code.

## Verified bounded rich merge preview

A first constructive step beyond the plan, using exactly the same three
inputs:

```sh
node spectral-merge-preview.cjs base.js.html left.js.html right.js.html \
  --base-source base.js --left-source left.js --right-source right.js --json
```

This is intentionally a narrow, safe assembly model:

1. A **carrier** branch must already contain the complete exact source
   candidate. The **donor** branch must have exactly the ancestor's source.
   Either left or right can be the carrier.
2. Every donor editor-div byte change must be explained by replacement
   or bounded addition/removal of source-neutral atomic annotation fragments
   (such as notes, SVGs, images and media). Verify ancestor/donor raw subtree
   digests, identity, placement and exact reconstruction of the entire donor
   fragment. Stable-ID insertion/removal rules are detailed below. An
   unaccounted edit, changed wrapper, serialization of a line break,
   ambiguous identity or reorder is not guessed.
3. Use the matched carrier annotation corresponding to that ancestor,
   requiring its old exact payload (or the identical already-present
   donor payload). Apply non-overlapping raw replacements only. All
   carrier bytes outside those exact ranges are retained. Changed
   source context is explicitly marked for review.
4. Independently re-inventory the result with the inert balanced parser:
   exact normalized source projection, inventory record count/order,
   kinds/IDs, anchors, all unchanged own-tag/atomic subtree digests and
   selected donor digests must match. This verifies assembly against our
   bounded parser, **not** browser safety or the explanation's truth.

Exit 0 means a verified *preview*, 1 means refused, 2 means invalid
invocation. JSON includes the inert `editorFragment`, exact SHA-256 and
byte count, input source candidate hash, selected record provenance and
verification results. The human summary only lists selected records and
digests; `--json` allows another tool to inspect fragment text. No
source or HTML file is written. No executable HTML page is produced.
Do not open the raw fragment as an active HTML document; it can contain
the original active or external content. This is not a sanitizer.

All previews are `requiresReview:true, mergeReady:false`. The editor
div is the boundary; out-of-div head/scripts/metadata are not merged or
represented by the output. Complete companion serialization, browser
projection, document revision and interactive approval checks remain
necessary before saving. When both branches have distinct source edits, the bounded reversible
literal rebase described below can sometimes establish a source-complete
carrier; otherwise the result remains a source-only plan. Rich conflict choices,
non-atomic changes and reordering are intentionally not implemented yet. Refusals list why each direction was unsafe rather than
discarding unknown bytes.

Verified on the shipped kdtree walkthrough: one branch reconfigures
`this.left = null;` to `this.left = undefined;`; the other edits one
note. The preview has the carrier's exact code projection, all 24
notes (exactly one changed), all 21 SVGs unchanged, the L4 source-line
identity retained, every other carrier fragment byte unchanged. The
optional Python lxml audit `python test/audit-merge-preview.py` checks
those properties independently, via the actual CLI.

### Bounded additions and removals

The bounded assembly accepts at most 128 changed donor records and 32
new annotations per pass. A donor can now add or remove atomic source-neutral annotation records
with stable, unique IDs. Anonymous additions/removals remain review-only.
For an addition, strip the new subtrees from donor and prove the entire
remaining raw fragment is exactly the ancestor plus verified changes.
Map its gap back to the ancestor, refusing gaps on or within changed
fragment boundaries. Find an exact, unique, two-sided raw context in
the carrier (including beginning/end affinity); no nearest-line guess.
New contiguous annotations retain donor order. After assembly, require
the exact new ID, raw subtree, intended anchor key and calculated raw
insertion position in the resulting inventory. Same additions already
present in the carrier are deduplicated only if exact and co-located.
For a removal, require the carrier's existing stable ID, exact payload
and unchanged anchor/context/order, or independently verified identical
absence; conflicting deletion/edit or uncertain context needs review.

The preview's proof includes inserted, removed and transplanted counts.
All surviving records are independently checked in order, and all raw
carrier bytes outside selected changes are retained. The 24 original
notes and 21 SVGs of the shipped kdtree remain intact when a new note
is added to L100 while code at L4 is changed on the other branch.
A separate lxml check verifies this precise placement and the exact
source projection. The preview is still inert, not a complete companion
or approval to commit. No automatic handling of arbitrary nested
markup, moved anchors, incompatible simultaneous additions or unsupported source-changing branches.

### Distinct source edits on both branches

If neither branch already contains the candidate source, a second bounded
attempt now aligns the ancestor, left and right editor fragments to the
exact composed source before applying the existing annotation proof.
The initial three-way source and rich conflict classification must permit
review. Each rebase computes a bounded projected-source edit script, maps
each hunk through verified projection origins to one literal visible text
node, and changes only those exact raw text ranges. It refuses ambiguity,
markup crossings, entities, synthetic line breaks (BR/block separators), invisible-character edits,
nonliteral nodes, insertion at node boundaries and more than 64 hunks. A
bounded literal LF edit can now compose inside a single existing raw text
node, under the stricter conditions below.
No tag or attachment is rewritten. The forward result must reproduce the
target projection, preserve every inventory record's own-tag or atomic
subtree digest and order, and the reverse rebase must reconstruct the
original editor fragment byte-for-byte. This is not a general lossless DOM
editor; it deliberately refuses broad changes rather than removing
formatting and explaining it away.

After alignment, the previous donor skeleton and carrier replacement,
insertion/deletion and candidate inventory checks still apply. JSON now
includes `sourceCandidate` for the independently composed source,
`sourceRebase` with all three original raw edit ranges/digests,
`proof.literalSourceRebaseReversible` and
`proof.rebasedCarrierOutsideSelectedFragmentsUnchanged`. The original
carrier's literal source bytes may intentionally differ. All transferred
annotations are marked for review because their source context may have
changed. The user must still review all source and annotation context;
no write or complete companion has been produced.

Actual walkthrough: independent L4 null-to-true and L100 root-to-node
literal source changes plus one note payload modification compose with
the exact combined source, 24 notes (one edited), all 21 SVGs identical,
L4/L100 retained. The optional lxml audit verifies the result through
the production CLI. A source edit spanning styled nodes or replacing an
HTML entity or synthetic line-break token still refuses.

#### Narrow reversible literal LF extension (29 Dec 2026)

A direct line feed can be inserted/deleted **strictly inside one existing
literal, unescaped text node** (not a synthetic BR or block break). Both
original and target authoritative source ranges must have unique, contiguous
projection origins, with no hidden normalization except CRLF/CR to LF; the
target's actual exact bytes remain authoritative. The raw editor boundaries
must be strictly interior, so no choice between adjacent annotation/control/
style nodes is invented. No markup, entity, formatting attribute, stable ID,
annotation payload or hidden prefix/suffix is added/removed by this operation.
For a pure whole-line prepend/append (or exact inverse), a bounded unique
whole-old-projection occurrence identifies the retained source rather than
matching individual letters from a new comment; each inserted affix still
must prove an interior raw text-node cut. Ambiguous source normalization,
collapsed lines, invisible characters, raw markup delimiters or synthetic
BR boundaries refuse. In both directions the original full inventory
own-tag/atomic subtree hashes and order, exact projection, and byte-for-byte
reverse reconstruction remain required.

In the shipped k-d tree rich walkthrough, independently add a new static
PNG at a verified source index and prepend a distant comment on the other
branch. Previously refused because any line feed was forbidden. Now both
original companions rebase reversibly to the exact selected source; the
actual smart-reopen branch's separate BR layout can coexist with the other
layout, the independently added PNG and 46 pre-existing note/SVG/img payloads
are byte-identical in the result, and the full combined preview/audit is
verified. This is deliberately not support for all multiline edits: actual
synthetic line-break rewrites or crossing text-node/annotation boundaries
still refuse instead of guessing. Inspect source and explanation context;
no writes or human approval occur automatically.

## Complete companion preview (inert JSON only)

```sh
node spectral-merge-companion.cjs base.js.html left.js.html right.js.html \
  --base-source base.js --left-source left.js --right-source right.js --json
```

This additional entry point builds the complete native companion text only
if the editor merge verifies **and** the three original envelopes are
identical outside their editor fragments, authoritative plainText metadata
strings and ordinary ISO save timestamps. The native extractor must find
one unambiguous editor div and immediately following metadata script,
each with a unique matching ID. Flat JSON metadata must have unique
keys, supported format/version and exact plainText equal to the supplied
source file (including CRLF, BOM and whitespace). Unknown scalar metadata
is retained exactly; nested or malformed records refuse. A difference
to CSS, scripts, title, source URI, framing or other metadata is an
explicit `outer-shell-change` refusal, with per-input shell digests.
No guessing which shell to keep.

Once the editor merge succeeds, retain the selected carrier's exact
outer bytes and replace only the verified editor span and encoded
plainText JSON token. Escape <, > and & inside JSON so source literal
script delimiters do not terminate metadata. Inherit the carrier's
existing savedAt rather than inventing a new save; report all input
timestamps and notSaved=true. Re-extract the complete document,
verify exact editor digest, matching source metadata/projection,
inventory count and original common-shell digest. JSON contains
`sourceCandidate`, `companionHtml`, both byte sizes and SHA-256 hashes,
shell provenance and earlier merge verification results. Human summary
shows hashes and inherited provenance only. Exit 0 verified preview,
1 refused, 2 invalid invocation. Actual kdtree complete output checked
against independently reconstructed expected document and lxml parse.

**Do not render this as trusted HTML.** Existing active scripts and
markup are retained as text, not sanitized. No file creation, source
write, active HTML opening or canonical save is performed; all results
require review and have mergeReady=false. A future approved write
workflow must verify input revisions, destination, exact paired bytes
and recovery, and independently validate actual editor/browser behavior.

## Explicit source conflict review

```sh
node spectral-merge-review.cjs base.js.html left.js.html right.js.html \
  --base-source base.js --left-source left.js --right-source right.js --json
```

This read-only review groups overlapping ancestor-relative source edits
into connected components, rather than presenting contradictory
pairwise choices. It verifies replay against both branches, deduplicates
identical independent edits, and preserves all unrelated source edits.
Each conflict group has a deterministic ID, exact base range (UTF-16),
bounded base/left/right text previews and complete alternative hashes.
Each choice selects the **whole connected region** from base, left or
right; no default or implicit concatenation, including competing
insertions at a shared boundary. Multiple groups require independent
choices. Select base only if intentionally discarding both branches'
conflicting changes for that group.

JSON includes a `choicesTemplate` object. Copy only that object into a
local choices.json and set each `choose` from null to
`"base"`, `"left"` or `"right"`. Keep the IDs and reviewId unchanged.

```sh
node spectral-merge-review.cjs base.js.html left.js.html right.js.html \
  --base-source base.js --left-source left.js --right-source right.js \
  --choices choices.json --json
```

The review ID hashes all six exact UTF-8 inputs, including the full
HTML shells, not just source projections. Any input change invalidates
the choice file; unknown IDs, duplicate keys/choices and unknown
choice values refuse. Null/missing choices stay pending, never
produce a candidate. After all choices, JSON contains a speculative
source-only text candidate with byte count and SHA-256; there are no
compiler-conflict markers. The human-readable mode (omit --json)
prints bounded quoted source and note previews with control characters
escaped.

**Rich decisions remain separate.** The review lists rich conflicts,
ambiguity, note payload previews and context warnings with the prior
semantic plan. Source choices do not authorize choosing or deleting
rich records, do not construct a companion and do not enable a
canonical write. Exit 0 means source-only candidate (rich conflicts
can still exist), 1 means more source choices required, 2 means invalid
or unavailable review. Explicit rich conflict resolution and complete
companion revalidation are the next steps; all reviews retain
requiresReview=true and mergeReady=false.

Tested with independent choices in disjoint connected conflict groups,
same-position insertions, partial decisions, stale or invalid manifests,
exact CRLF and preservation of independent changes. On the actual
kdtree, a choice for the competing L4 edits leaves the other branch's
independent L100 change in the source candidate, with the edited note
still separately reviewable.

### Explicit rich conflict choices (same authoritative source)

```sh
node spectral-merge-rich-review.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js --json
```

For competing changes to an existing, uniquely identified atomic annotation,
the review includes the base/left/right payload previews and exact digests.
Copy `choicesTemplate` to a JSON file and set each `choose` to `base`,
`left`, or `right`. Run the same command with `--choices choices.json`.
Missing or null choices remain pending; no implicit acceptance or default.
Every manifest is bound to the original six full-file hashes.

This bounded first rich-choice implementation requires identical exact source
bytes in the three files, common verified companion shells, matching stable
IDs, same source anchor and no order/context change. It rejects ambiguous
identity, deletion versus edit, competing insertions and moved/non-atomic
records. Each chosen atomic payload is copied by verified raw subtree range
into both branches; unaffected records and anchors are checked, then the
existing exact donor/companion assembly proof verifies the final result and
each selected subtree. Independent supported changes remain intact.
The result is a **read-only**, inert complete companion preview, not a
sanitizer, file writer, or permission to save. The JSON contains original
input hashes, normalized branch hashes, explicit selections, exact source
and companion text/digests. Human summary quotes note previews.
Exit 0 verified rich-choice preview, 1 pending/refused, 2 invalid input.
Source conflict review is still separate: do not substitute resolved files
for original inputs without a new review; combined source/rich resolution
requires verified rebase and remains future work.

### Combined review: choose source, then rich payloads

```sh
node spectral-merge-combined-review.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js --json
```

Use the original six files for every round. Copy the returned
`choicesTemplate` into choices.json, select each `source.choices[].choose`
(`base`, `left`, `right`) and add `--choices choices.json` to the same
command. If rich conflicts remain, copy the **new** template and set
`rich.choices[].choose` similarly. Do not reuse the rich choices after
changing source choices; the inner review ID binds the three normalized
companions and chosen source, while the outer ID binds all original inputs.

The exact candidate source is constructed from explicit conflict groups and
independent edits. Each original companion is individually rebased to that
candidate using the bounded, reversible literal-text-node proof. Only the
editor fragment and declared source JSON field may change, with every outer
shell, inherited timestamp, annotation payload and inventory order verified.
Then the same-source rich conflict proof and full companion assembly run.
Unchanged or non-conflicting layers need no arbitrary choice. Unsupported
source markup boundaries, ambiguous/reordered records, non-atomic rich
conflicts and outer shell divergence refuse rather than guess.

A successful JSON result contains the exact source and complete companion
text/hashes, original review ID, source choices, normalized branch hashes
and rich choices. Check all annotation context after source rebase; a
verified attachment is not proof that its explanation is still correct.
No input is written, no script executes, and the result remains an inert
preview (not a sanitizer or save). Exit 0 verified combined preview, 1
pending/refused, 2 invalid. The individual source and rich review tools
remain available.

### Export a reviewed merge as a new pair

After completing combined review, use the same six original files and
completed choices with a *new* destination directory and source filename:

```sh
node spectral-merge-export.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js --choices choices.json --output-dir reviewed-merge --source-name example.js --json
```

For a conflict-free review, `--choices` is optional. If the preview
has unresolved choices, return to combined review. Otherwise inspect
`review.sourceCandidate`, `review.companionHtml` (as inert text) and
`approvalTemplate`. Copy the approval template to approval.json,
set only `approved` to true, then run exactly the same command with
`--approve approval.json`. This is an explicit local acknowledgement,
not authentication or a cryptographic signature. The approval binds
original review ID, choices digest, exact source and companion SHA-256,
canonical new destination directory and both filenames. Any change
requires a new preview/approval.

The parent directory must exist; output directory must not exist
(including empty directories and symlinks). The source name must be a
portable single filename, matching declared sourceFileName if present.
The tool never overwrites inputs, directly installs into canonical files,
or launches HTML. It recomputes the full review, rechecks original
hashes immediately before and after paired writes, creates the directory
exclusively, opens output files exclusively, flushes and rereads bytes,
then verifies the complete native companion and projection. The
`spectral-merge-receipt.json` completion marker is written last.
On an ordinary failure it removes only files it created and the new
empty directory, reporting any cleanup problem. A crash can leave an
incomplete output directory; absence of a valid receipt means do not
use the pair. This is not a filesystem-wide atomic transaction or a
defense against a hostile process modifying the destination. Use a
trusted private parent directory. Any original sourceUri or savedAt
metadata is inherited provenance, not a new save, and active HTML is
not sanitized. Inspect/reopen the new source and companion before
considering integration. Exit 0 exported, 1 preview/refused, 2 invalid,
stale approval or I/O failure.

### Visual offline review page

Generate a standalone HTML report from the original six files:

```sh
node spectral-merge-review-page.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js > review.html
```

Open review.html locally. Source conflict cards show ancestor/left/right
alternatives, offsets and hashes; select choices and download choices.json.
Run the same command with `--choices choices.json` and a **new** output
report filename (e.g. review-round2.html). If rich conflicts remain,
choose the corresponding annotation payload, download the updated choices
file, and regenerate the report. The page does not calculate a new merge:
it displays the CLI-verified review and produces bound choice manifests.
Changing a source selection clears rich choices; changing any choice hides
the stale verified result and disables export approval. No default
selection. Context decisions remain visible; short note/source excerpts
are previews, not substitutes for inspecting original files. Once
verified, exact source and full companion are inspectable as inert text.

Optionally pass `--output-dir reviewed-merge --source-name example.js`
to include guarded export approval in a verified report. These options
do **not** create output files; the page requires an explicit review
checkbox before downloading approval.json. Run spectral-merge-export.cjs
with the same original inputs, choices and destination and --approve
approval.json to create the new pair. CLI recomputes/verifies the preview.

The single local page contains no external dependencies, network fetches,
active input HTML, media URLs or input event handlers. Authored CSS/JS are
embedded under exact hash CSP; input JSON escapes markup delimiters and
the script creates text nodes, never innerHTML. It is not a sanitizer for
the eventual native companion. Report includes private source/metadata
and must remain private. HTML generation exits 0 for any valid review
(including pending/refused); exit 2 for invalid invocation. Use unique
report filenames to avoid shell redirect clobbering an earlier report.
Dependency-free tests exercise choice controls and approval using a VM
DOM harness; optionally run `node test/review-page-browser.js` with
CHROME_PATH pointing to installed Chrome/Chromium/Edge for real-browser
rendering, not a replacement for full VS Code host validation.

### Stable identity for newly authored notes

Both active VS Code webview and standalone HTML editor now assign newly
created notes a normal HTML ID of the reserved form
`spectral-note-<32 lowercase hex digits>`, generated using 128 random bits
from the browser cryptographic random source, with collision checks
against currently present IDs. This fits existing native editor HTML and
the semantic merge engine's stable-ID logic without a format migration.
Notes retain ID on payload edit, ordinary saving and full editor
rehydration. Opening an old companion generates no new IDs for legacy
anonymous notes; existing custom IDs and duplicate diagnostics are
unchanged.

New insertion of a copied generated note intentionally receives a fresh
identity (including ordinary native paste, explicit multi-cursor paste,
linewise clipboard insertion and the HTML insertion API). Anonymous
notes in inserted fragments receive identities; custom authored IDs
are not silently rewritten. Previously present native paste nodes are
excluded. A cut-and-paste is treated as new insertion, not yet a
verified identity-preserving move. Arbitrary imported custom IDs can
remain ambiguous, and true clipboard/GUI behavior still needs platform
verification. If cryptographic randomness cannot allocate a unique ID,
the note remains usable and anonymous, never creates a known duplicate.

Note creation at a nonempty selection now collapses to its end, rather
than deleting selected compiler-visible code in the VS Code path.
Both editors' normal note authoring paths attach after selection.
Media IDs and explicit legacy-ID upgrade/move workflow are separate
future work. The reserved prefix is internal and should not be reused
for user-authored named anchors.

### Stable identity for newly inserted multimedia

Newly inserted root-level images, pictures, inline SVG, audio/video and
VS Code downloadable attachments use the same collision-checked random
allocator with reserved prefix `spectral-media-`. In both web editors,
anonymous media roots in newly inserted HTML or native paste receive
identities; already-present native paste nodes remain unchanged.
Nested media/graphics inside atomic records are not independently
relabeled. Authored IDs, SVG descendant IDs, and IDs on imported copies
are never rewritten: links, CSS, SVG fragment references and authored
markup may depend on them. Thus copied existing media IDs can still be
ambiguous and are flagged by semantic review rather than remapped
without reference analysis. A failed random allocation leaves anonymous
media. Reopening/hydrating/undoing old HTML does not assign IDs.

New explicit VS Code image/audio/video/attachment and SVG inserts,
including recordings and direct SVG paste, collapse the selected range
to attach after existing source rather than deleting it. Standalone
inline SVG now does the same; existing recording insertions already
collapsed. Generic intentional HTML replacement/paste retains its
documented selection behavior. Other native media controls and legacy
media promotion are future work. These changes do not remove the
legacy arbitrary command protocol; secured SIP/1 runtime is next.

### Branch-specific annotation context after source choices

After source choices are verified, the combined review compares every
branch's original authoritative source and annotation inventory with
its own reversible, source-rebased companion. Previously the rebased
rich review normalized source history; a note could preserve its
payload while the code explaining it changed. The new
`annotationContext` diagnostic in combined JSON and the offline
review page's **Explanation context after source choices** section
report these independently of competing rich payloads. The text CLI
also summarizes each branch.

- Branch source/candidate source and editor SHA-256 fingerprints,
  original review ID and deterministic evidence digest bind the
  diagnostic to the chosen source and exact original inputs.
- Ordered inventory identities are proven unchanged during reversible
  literal rebase. Even identical anonymous notes at the same position
  use their proven original ordinal; no heuristic identity match
  between different branches. Stable ID is displayed if present.
- Compare normalized anchor context and the authoritative raw
  UTF-16 source boundary range, including the previous and next raw
  line and the whole potentially anchored range. Hash the entire
  raw region plus relative boundary offsets; CRLF and omitted spaces
  are included. A distant edit may shift an anchor without changing
  its neighbourhood, while an edit on an adjacent line can change
  context with no change to the note itself. Regions above 8,192
  UTF-16 units are explicitly unavailable, not silently truncated
  for hashing. Nonunique mappings are flagged separately.
- Exclusive classifications: context changed; mapping/context
  uncertain; shift only; local context unchanged; branch source
  unchanged. Flags independently retain mapping uncertainty,
  projected and raw context changes and position shifts. A known
  change with uncertain mapping still requires review. Formatting
  records preserve own tags, not the source text within the span.
- Preview rows (up to 180 per branch, changed/uncertain prioritized,
  notes/media before formatting within each status) show original
  and chosen source excerpts as inert text, with line numbers,
  digests and explicitly abbreviated long previews. Summary counts
  and digest include **all** annotation records, with omitted count.
  Changing source choices hides stale context evidence; rich choice
  changes do not alter this branch evidence.

This is a conservative local comparison, not a proof that an
explanation is correct, that it was authored against this source,
or that this branch supplies an annotation in the final output.
Code dependencies can change anywhere; unchanged local context is
not a freshness certificate. Opaque and structural records remain
covered by existing merge verification but not classified as
explanations here. No metadata format change, source write, human
review replacement or new export permission. Review the full
original files and exact candidate before approval. A future
provenance mechanism can explicitly record the authoring source
revision and provenance of selected payloads.

Tests include exact raw whitespace/CRLF-only changes, near versus
far, repeated anonymous records, oversized/ambiguous context, own
tags, deterministic bounded evidence, real k-d tree counts and
independent Python reconstruction of raw neighbourhood hashes,
offline VM hostile source rendering and source choice invalidation.

### Construction trace for annotations in the verified output

Once both source and rich choices are verified, the combined review
now traces each final annotation to the exact branch record used
by the merge construction. The earlier branch diagnostics remain
available; the new **Annotations in the verified output** section
focuses on the actual accepted preview rather than every branch.

- The bounded merge assembler records output inventory ordinal,
  original carrier/donor ordinal, method, and exact payload digest
  while proving retained records, replacements and insertion order.
  If competing rich payloads were normalized to an explicit choice,
  the trace points through that synthetic normalization to the
  actually selected original branch/ordinal. Removed annotations
  have no output record. Every trace entry is rechecked against the
  original rebased record and the final parsed inventory. Missing,
  duplicate or mismatched routes refuse a misleading verified trace.
  Own tags, not enclosed source, are traced for formatting records.
- Reversible source rebase already proves each original branch's
  annotation order and payload. Output trace links back to the
  corresponding complete original-branch context record, even
  when omitted from the bounded branch display. If the placed
  output anchor differs from the rebased origin, flag it for review.
- Exact compatible records are **not** alternate authorship claims.
  Compare kind, identifier if present, hash scope, raw and semantic
  payload, subtree when atomic, exact projected/raw ranges, parent
  and context keys. Report all matching branch counts and up to
  eight ordinals per branch, including identical anonymous notes.
  A physical assembly route remains proven even when several
  compatible candidates exist. If another compatible version has
  changed or uncertain local context, show an additional flag even
  when the constructed origin itself saw unchanged source.
- The `outputAnnotationProvenance` JSON report binds the original
  review ID, chosen source, complete companion, choice digest,
  branch evidence fingerprints, and all output records to one
  evidence SHA-256. Summary counts all output annotations and
  methods; display prioritizes changed/uncertain context and
  alternative context flags, notes/media before formatting within
  status, with a 180-record limit and explicit omission count.
  Offline filter offers flagged records, notes/links/media, and all
  displayed records. Context/source snippets and note previews
  render only as inert text. Changing either source or rich choice
  hides this result; old branch evidence only depends on source.
- Export approval format and exact source/companion bytes remain
  unchanged. The new-only export receipt adds the recomputed output
  annotation evidence digest so reviewers can correlate it with the
  verified preview. It grants no new authority.

This trace establishes which bytes the current merge algorithm used,
not who wrote a note, when it was produced, or that the note is
semantically correct. Exact compatible records do not settle those
questions, and local unchanged context is not a freshness certificate.
The filter is a review aid, not a gate that silently approves
unlisted records. No new on-disk companion format or automatic rich
payload/source changes.

Additional tests include all three explicit payload choices, independent
donor replacement/adjacent insertions/deletion, identical anonymous
notes with multiple exact equivalents, other-branch context risk,
forged/reused route refusal, bounded output diagnostics, selected
right-note trace on actual kdtree, and VM filter/invalidation/hostile
payload handling. Independent Python audit compares all 24 ordered
raw note subtrees from actual output and the traced original branch,
exact source neighborhood hashes, choice/output fingerprints and
export receipt digest.

### Native VS Code visual merge panel

The combined review is now integrated into the active extension's
**Spectral Web: Open Visual Merge Review** command. It uses explicit
six-file pickers, immutable UTF-8 snapshots and a separate restricted
WebviewPanel, source-only raw hunks and rich ancestor/left/right
cards, bounded typed safe SVG thumbnails, verified merged overview,
and same context/provenance proof. Fixed messages bind choices to
the current displayed session/revision and original review IDs;
stale inputs invalidate instead of silently reloading. Native
new-folder export uses the existing guarded exporter, a read-only
proposal and separate explicit native confirmation. See
[VSCODE_VISUAL_MERGE.md](VSCODE_VISUAL_MERGE.md). Actual native GUI
certification remains pending; host+VM and independent audit use
real disposable files and production entrypoints.


### Dedicated native two-way visual diff

The active extension now also registers **Spectral Web: Open Visual
Diff Review** (four explicitly picked saved source/companion files).
No ancestor, merging, approval or writes. Shared immutable local
snapshot/recheck, source raw hunk replay and safe overview code,
source-only difference cards with old/new raw neighborhoods, rich
change filters/search, explicitly unpaired ambiguity groups, outer
envelope comparison and matched annotation raw context evidence.
Distinct nonempty stable IDs cannot match by fallback source anchor
or resemblance: unmatched different explicit IDs remain additions
and removals. This prevents a real false-modification classification.
Both panels support fixed host-resolved source navigation (only
selected original files and displayed ordinal/hunk positions;
exact UTF16/BOM/editor position roundtrip). Safe embedded RGB/RGBA
PNG previews re-encode bounded verified scanlines, strip metadata
and are rechecked by the UI (no original URI/markup attached).
Unsupported raster and video, and audio outside the verified bounded WAV
profiles, remain safe inventory placeholders. See VSCODE_VISUAL_MERGE.md.

### Complete rich-change search in large native comparisons

When a verified native two-way Visual Diff has more than the initial
180 classified rich-layer changes, select the existing filter and type
a search, then click **Search all N changes** (or press Enter).
Previous/Next navigate complete matching rows, 20 at a time. The
result reports its exact match count across all classified changes,
not only the initial visible slice. Changing the filter returns to
the initial local slice until another complete search is requested;
Back to initial changes also returns to that view. Search covers
bounded note/styled-text previews, IDs, kinds, status and style
summaries, not full attachment content. Unsupported/ambiguous
identities remain in the distinct explicitly unpaired section.
The matched-context lane has its own complete search and paging when
verified matching records exceed 180. Filter changed/uncertain, shifted
or all, search IDs, kinds, method/status and bounded raw context
previews. Source-anchor buttons are available only when the host
verifies the exact corresponding original boundary; candidate matches
remain diagnostic, not proof of correctness. Ambiguity groups remain
independently bounded; the full annotation audit is still available.

The saved-file Visual Diff, pinned Historical Visual Diff, and
committed-vs-saved Working Copy Diff use the same host-only complete
index and fixed typed page request. A page receives verified
source/companion identity checks before and after computation,
bounded response size and deterministic priority order. The host
authorizes exact source-anchor navigation only for the currently
issued page rows, never a webview-supplied source path or offset.
Committed navigation remains virtual/read-only; working-file edits
invalidate the comparison. Earlier initial/overview navigation and
audit declaration bindings remain unchanged. Unverified comparisons
and offline illustrative pages keep the explicitly bounded local view.

Paged SVG/PNG cards reuse the exact-hash-verified, inert preview
builders, with at most 8 SVG and 2 PNG previews per page and separate
node/byte/pixel limits. Budget-exceeded or unsupported media remain
inventory placeholders with original content intact. No raw active
HTML/attachment URI is sent to the webview and no source or companion
write is performed by search, paging or navigation. Desktop execution
still needs a native VS Code smoke run; production host and authored
UI behavior are covered by real-file/Git and isolated VM tests.


The shared source edit-script implementation also now treats
supplementary Unicode scalars as indivisible diff tokens, converting
verified ranges back to exact UTF-16 offsets. This closes a subtle
source-integrity hole: changing the high surrogate on one branch and
the low surrogate on another could otherwise look like disjoint
edits and compose a third unintended valid Unicode character. The
two whole-scalar replacements now form one conflict. Exact source
replay and UTF-8 roundtrip are still required. Regression covers
both alternatives, supplementary insert/delete, and visual hunk
hashes; any malformed/split scalar substring in the defensive visual
formatter is labelled and hashed as UTF-16LE rather than silently
using a replacement character.

## Optional Git semantic display driver (textconv)

For an individual companion, preview its text representation:

```sh
node spectral-textconv.cjs "program.js.html"
```

This is a read-only, single-file display transformation, not an extractor,
source authority, or merge driver. Git typically passes a temporary file
containing a historical blob, so the tool deliberately does **not** look for
sidecars. The declared source (where available) is displayed as JSON strings
with explicit line endings; otherwise it reports normalized renderer
projection only. A mismatching or opaque projection is marked, never passed
off as verified source. The ordered rich inventory contains kind, ID, projected
anchor, semantic/raw hashes and bounded note previews, without dumping media
markup or media bytes. Full companion and editor hashes expose even changes
outside the classified records. Control characters are escaped. Invalid
UTF-8, unsupported file types, stale reads and excessive sizes fail safely;
an unsupported HTML layout is explicitly marked unavailable with a raw hash.

To enable this optionally in a **trusted** repository, add narrowly scoped
patterns to its `.gitattributes` (do not automatically assign all HTML):

```gitattributes
*.js.html diff=spectral
*.java.html diff=spectral
```

Set the trusted installed script path manually in that repository; below is
a POSIX shell example (the outer quotes preserve the inner path quotes):

```sh
git config --local diff.spectral.textconv 'node "/absolute/path/to/Spectralweb_vscode/spectral-textconv.cjs"'
git diff --textconv -- program.js.html
git show --textconv HEAD:program.js.html
git diff --no-textconv -- program.js.html
```

On Windows, use an absolute script path with forward slashes and quote
the value for your shell (for example PowerShell single quotes around the
whole value and double quotes around the script path). Use an installed,
trusted copy of the script, not executable code taken from an unreviewed
branch. Configuration is local and opt-in; Spectral never changes Git
config, attributes, index, working tree or history. The last command shows
raw differences. For a patch intended to apply, use `--no-textconv`; the
semantic display cannot be used as a patch or as a compiler input. For an
actual lossless merge, use the separate Visual Merge Review with all three
original companions and their source files. Git textconv does not resolve
conflicts or establish cross-version annotation identity. Cloud tests use
a disposable real Git repository; Windows/native desktop validation remains
separate.

## Historical Git review: compare exact committed source and companion

Unlike textconv (which receives only a single companion), this command reads
the paired source and companion from each of two explicitly selected commits.
It is a **read-only** local Git history inspector:

```sh
node spectral-git-review.cjs --repo "/path/to/local/repo" --left refs/heads/main --right HEAD --source "src/program.js" --companion "src/program.js.html"
```

Add `--json` for machine-readable evidence and diff, or `--audit` for the full
annotation audit (JSON; requires verified projections, balanced inventories
and nonstale metadata). The two references may be HEAD, a full lowercase
SHA-1/SHA-256 object ID or an explicit fully qualified local ref under
`refs/heads/`, `refs/tags/` or `refs/remotes/`. A remote-tracking ref is
only a locally stored pointer, never fetched. Choose the local root or bare
repository explicitly. Both file paths are repository-relative literal
UTF-8 (forward slash separators), the same on both revisions. Rename
comparison and working-tree comparison are not included. Use exact commit
IDs for reproducibility or consult the resolved IDs in every report.

The tool pins both refs before collecting contents, uses NUL-delimited exact
tree entries (regular blobs only), reads raw object bytes without filters or
textconv, independently checks blob identity and SHA-256, and preserves exact
UTF-8 BOM and CR/LF/CRLF. Inputs are capped at 2 MiB source / 8 MiB companion,
20 MiB total; each local Git command has a 5-second timeout. Missing, ambiguous,
non-UTF-8, symlink, tree, submodule or excessive blob inputs are refused.
The program uses literal argv, removes inherited Git overrides, disables
replacement objects, optional locks, prompts, lazy fetch and all remote
protocols; it neither switches branches nor writes files, config, index or
history. Use a trusted installed Git executable and explicit trusted local
repository. The cloud verification uses Git 2.56.1; native Windows testing
remains to be performed.

Both the exact resolved commit/blob IDs and independent byte SHA-256 appear
in `evidence`. They bind the existing semantic diff or complete audit to
committed content rather than similarly named dirty current files. Exit 0
means reviewable source projections (not approval); exit 2 means unsupported
or unverified input. This tool never automatically applies edits, emits a
patch, opens corresponding current-worktree lines, or merges. The
source/companion pair from a historical commit is the comparison authority,
not evidence that current files or explanations are correct.

Future native historical Visual Diff/Merge panels must use pinned history
and virtual read-only source locations, never silently jump to current
worktree coordinates.

### Native VS Code historical visual comparison

Use Command Palette → **Spectral Web: Open Historical Visual Diff Review**.
This is separate from Open Visual Diff Review (the latter still compares
four explicitly selected saved files). Choose a local repository root or
bare repository, earlier and later committed references, and literal
repository-relative source and companion paths. The proposed companion name
is just a suggestion; confirm or replace it. Cancel any picker to stop.
A trusted workspace is required.

Reading historical pairs runs in a bounded worker, off the extension host's
main event loop. The panel displays pinned commit IDs, independent SHA-256
evidence, blob IDs and paths, then the same source/rich lanes, inert SVG
and PNG previews and advisory explanation context as saved-file visual diff.
A dirty or changed current checkout and subsequent ref movement do not
change captured history. Recheck captured blobs verifies the in-memory
fingerprints; it does not promise that a pruned Git object is still present.

Open committed source or a displayed hunk/annotation opens only an isolated
read-only `spectral-history:` virtual source document containing the captured
committed text. It does not jump into an editable worktree file. Exact cursor
selection is checked against the virtual document; if the host cannot
preserve the captured text, navigation is refused rather than misleading
the reviewer. The historical provider serves only host-created per-panel
URIs while the panel is alive and the workspace remains trusted. Closing a
panel releases its captured content; re-open the review for fresh captures.

Optional complete audit is saved only to a user-picked new JSON file and
includes additive `gitHistory` with exact commit/blob evidence and history
digest. The established annotation review declaration/checklist binding
continues to describe the four exact source/companion byte fingerprints,
not commit identity (equal byte pairs can occur in distinct commits).
No merge or source/companion write is available in this historical panel.
Use the normal Visual Merge Review for explicit decisions and guarded
new-only export. Native historical three-way merge remains follow-up work.

Cloud tests exercise the actual contributed command, real local Git worker,
host adapter, authored webview script in a headless VM, readonly virtual
navigation semantics, exact audit and refusal paths. The real desktop
webview and native VS Code text-document rendering still need Windows or
other graphical host verification.

### Historical three-way merge: explicit common ancestor, preview only

```sh
node spectral-git-merge-review.cjs --repo "/path/to/local/repo" --base BASE_FULL_ID --left refs/heads/left --right refs/heads/right --source "src/program.js" --companion "src/program.js.html" --json
```

The base is explicitly chosen and must be a common ancestor of both pinned
branch commits according to local Git ancestry. It is not automatically
selected or asserted to be the best merge base; a shallow/incomplete history
that cannot establish ancestry is refused. All six blobs use the same exact
raw committed-byte proof as historical two-way review, with 2 MiB source /
8 MiB companion / 30 MiB combined cap and five-second timeout per Git command.
No fetch, checkout, filter, configuration, index, or branch write occurs.

1. Copy the **outer** `choicesTemplate` from the JSON (format
   `spectral-git-merge-choices-v1`) to a new local JSON file. Select an explicit
   base/left/right alternative in each required source choice. Do not edit
   the binding hashes or record IDs.
2. Rerun with `--choices choices.json --json`. If source resolution succeeds
   and competing rich records remain, copy the new outer template; choose
   rich payloads independently and rerun.
3. Verified combined preview displays exact source candidate and complete
   inert companion. It is still **not permission to apply**. To get the
   complete annotation audit without embedding the candidate source/HTML
   in the JSON, use `--audit` instead of `--json` (and the final choices file).
   Audit mode returns both existing output byte evidence and the pinned
   historical provenance; all annotation declarations begin unreviewed.

Choices are additionally bound to the six actual committed blob identities,
paths, commit IDs and ancestry evidence. A ref moved to a different commit
is rejected even if the committed bytes are identical. Substituting the
corresponding full pinned commit IDs for the original ref aliases is allowed.
The inner existing combined choice manifest retains its original exact
content and decision bindings. No choices are written by the program.

Default output is a concise review summary. `--json` intentionally contains
the complete preview including user-provided multimedia markup when the
review succeeds; do not render arbitrary HTML from it. `--audit` emits a
candidate-payload-free audit/status. Exit 0 means verified preview, 1 means
explicit choices still required, 2 means unsupported/blocked/invalid. The
program never writes source, companion, checkout, index, a merge commit or an
export file. Native historical three-way conflict UI remains follow-up work.

#### Visual offline historical merge choices

Replace `--json` with `--page` and redirect stdout to a **new** HTML file:

```sh
node spectral-git-merge-review.cjs --repo "/path/to/local/repo" --base BASE_ID --left LEFT_ID --right RIGHT_ID --source "src/program.js" --companion "src/program.js.html" --page > historical-review.html
```

Open the local review page, inspect the pinned commits and source conflict
alternatives, select source choices and click **Download historical
choices.json**. This downloads the outer history-bound manifest, not the
inner generic choice file. Rerun the same command with
`--choices historical-choices.json --page` redirected to a new page, then
select the rich choices and repeat. Use the same resolved full IDs to avoid
accidental ref movement. After both rounds the page displays exact
compiler-visible source and companion as inert text. It never executes
companion HTML, writes originals, opens the checkout or offers an export
approval. Use `--audit` separately for the complete review checklist.
`--page` exits zero when a page was successfully generated (even if
choices or review blockers remain); consult the displayed review state.
No native webview is required for this offline workflow.

### Native historical visual three-way review

Command Palette → **Spectral Web: Open Historical Visual Merge Review**.
Select the local Git repository, explicit common ancestor, left and right
committed revisions, source path and companion path. The worker pins and
checks the ancestor and all six blob fingerprints before opening the native
panel. Current checkout and ref moves do not alter the review. Select
source conflicts, Apply choices to preview, then rich conflicts, and apply
again. Exact source/companion preview, safe diagram and raster thumbnails,
annotation evidence and pinned history all use the verified existing merge
engine. Use Open committed source or hunk/annotation navigation to view only
the captured read-only virtual source, not current files. Historical diff
and merge share a bounded per-panel virtual source registry.

The historical native panel supports **explicit new-only export** after a
verified preview (see below); no checkout apply controls are available. Save complete annotation audit is a separate
explicit new-only JSON file picker, with history-bound choices and commit
evidence additive to the existing exact byte checklist. Check review
declarations does not authorize export. The ordinary saved-file native
merge/export workflow remains unchanged. Guarded new-only historical
output uses the exact immutable capture, not a checkout. The native graphical test is included
under `--host` but remains unverified in the cloud without VS Code.

#### Guarded historical new-only output (CLI)

Once the history-bound source/rich review produces verified preview, use a
new local destination **outside the selected repository, worktree and Git
administrative directories**. Preserve the companion's declared source
filename. Run with the same pinned IDs and final history choices:

```sh
node spectral-git-merge-export.cjs --repo "/path/to/local/repo" --base BASE_ID --left LEFT_ID --right RIGHT_ID --source "src/program.js" --companion "src/program.js.html" --choices historical-choices.json --output-dir "/new/local/output" --source-name program.js
```

This prints a JSON approval template and writes nothing. Review the exact
source and companion using the historical review page. Copy only
`approvalTemplate` into a local new JSON, set `approved` to the literal true
boolean, then rerun the same CLI with `--approve approval.json`. The approval
binds pinned commit/blob history (not merely text), historical and inner
choice digests, verified output hashes, annotation provenance digest,
portable filename, canonical new destination, and parent/repository location
evidence. Changed choices, moved same-byte branch refs, changed destination,
replaced parent and any existing/symlink destination are refused. Substitute
full pinned commit IDs rather than moving aliases.

Exclusive creation produces a new directory with the exact source and HTML
companion, and a history-bound `spectral-merge-receipt.json` verification
record written last. Source projection, metadata and exact bytes are reopened
and checked; capture and directory/file identity are rechecked before and
after writing. Ordinary saved-file exports use the same strengthened
publisher. On failure it cleans up only still-identical files; known partial
prefixes may be cleaned, changed or replaced files/directory are preserved
with an explicit incomplete-output error. Portable Node pathname operations
cannot make adversarial same-user rename races atomic; the publisher fails
closed on detected changes and never recursively deletes. No Git checkout,
index, commit or merge command is performed. Existing companion active
markup remains inert in preview, **not** sanitized for arbitrary opening.
The native historical Visual Merge exposes this same publisher only after
its separate native confirmation (below).

#### Native historical Visual Merge — explicit new-only export

After both conflict rounds, inspect the **Verified exact output**. Choose
**Prepare export to new folder** and select an existing local parent outside
the repository and its Git administrative locations. Spectral proposes a
uniquely named new folder and preserves the declared source filename (or
asks for one if the metadata omits it). The preview shows the exact
destination, original history binding and output hashes. Tick the review
checkbox and click Export verified pair, then confirm the separate native
modal showing history/choice/output fingerprints and destination. The
webview message alone never writes. Canceling either picker or modal writes
nothing. Changed choices invalidate pending approval; a replaced parent,
capture/trust change or old revision refuses the write. A successful export
shows the new pair and receipt location. No checkout, index or Git merge is
performed, and prior files cannot be overwritten. The optional audit
continues to be separate from approval.

### Everyday Git review: compare saved working copy to a pinned baseline

Command Palette → **Spectral Web: Compare Saved Working Copy to Git**.
Choose a local non-bare Git worktree, baseline ref (HEAD is the default), and
the repository-relative compiler source and companion paths. Both must exist
as regular blobs at the committed baseline and as regular files at the
same literal saved worktree paths; no symlinks, traversal or administrative
paths. Added/deleted/renamed paths are not yet handled by this command.

Left side is exact committed source/companion, independently fingerprinted
from pinned Git objects, and opens an immutable read-only virtual source
document. Right side is exact saved working files, **not the staged Git
index or unsaved editor/rich drafts**. Right navigation uses the selected
saved source with checked source offsets. The panel shows code changes
separately from enrichment changes, safe media previews, and complete
annotation audit if projection/metadata are verified. A stale working
companion is explicit unverified rich evidence, not an instruction to
overwrite or silently reconcile the source.

Unsaved text documents refuse opening; later dirty edits, changed saved
files or replaced worktree root invalidate the comparison. Recheck or
reopen after saving/reviewing the current files. Moving a ref does not alter
the pinned left baseline. Explicit optional audit is a new-only JSON with
additive Git/working evidence, exact four-file byte checklist unchanged.
This comparison never writes the checkout, source, companion, Git index or
ref. The historical-only and four-saved-file review commands remain
separate. Native optional host fixture included; cloud headless
verification does not certify real graphical behavior.

#### Working-copy CLI and offline visual review

```sh
node spectral-git-working-review.cjs --repo "/path/to/local/repo" --baseline HEAD --source "src/program.js" --companion "src/program.js.html" --json
```

The baseline defaults to HEAD; use a full commit ID to reproduce. This CLI
reads the exact pinned committed pair and same literal saved disk paths
using the same worktree-root, symlink and byte-snapshot checks as the
native command. An ordinary CLI cannot detect unsaved editor buffers:
only saved disk bytes, never staged contents, are reviewed. Default output
is a readable semantic diff; `--json` is the full machine-readable
comparison, `--audit` a complete annotation audit only when projection
and inventory proof is available. Use `--page` to emit a self-contained
inert visual review to stdout (redirect to a NEW file). Offline views
are fixed snapshots; regenerate after saving newer files. A stale
companion is diagnostic/unverified, never updated by this command.
Optional `--exit-code` (not with `--page`): zero for byte-identical verified
inputs, one for a verified change including companion shell bytes,
two for invalid/unverified comparison. Without it, verified comparison
returns zero regardless of changes. Page generation can return zero even
if its visible classification is provisional. No local repository writes,
filters, checkout, Git index or commits are involved.

In VS Code, the same **Compare Saved Working Copy to Git** is now available
in Explorer file context. From Command Palette or Explorer, an active local
source or companion suggests its repository-relative source path; a
regular sibling of a multi-extension `.js.html` / `.java.html` companion can
be suggested. The active workspace folder is merely a suggested repository
picker default. The user still explicitly selects the root, baseline,
source and companion; an outside-path suggestion is never followed.


### Audio comparison evidence

For verified paired embedded WAV annotations, the visual panels compare
independently bound original and decoded digests. Matching rate, channels
and duration permit exact per-sample differences only when both strict
bounded PCM previews are available. Waveform-only differences are advisory
peak-envelope differences, not identity evidence; differing timelines are
not compared directly. Comparison does not change annotation identity,
source alignment, merge choices, source or companion bytes. A user may
play short verified data-only previews explicitly; no autoplay, external
URL or original codec/markup decoding is used by the panel.


### Conventional source-pair fast path

The separate paired Visual Diff/Merge commands use two/three explicit
saved source picks and one native confirmation of exact conventional
".html" siblings. Host checks bounded immutable source/HTML snapshots,
renderer projection, known metadata disagreement, trusted local path
and physical file identities, dirty state, and rechecks after the
confirmation. Legacy metadata-free agreeing projection is labelled
without claiming raw byte equivalence. The same confirmed snapshots
feed the existing read-only review, which still distinguishes code and
enrichment edits, and any export retains the additional approval and
new-only destination. Manual explicit four/six-file review stays
available; there is no implicit repair, save, merge or arbitrary path
from the browser.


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

An explicitly selected local VS Code two-way/three-way review's stale page
offers a fresh read-only review of the same saved file names, with a native
exact-path/hash confirmation. Prior identities, choices and export approvals
do not transfer. Conventional pair verification remains mandatory for that path;
programmatic captured previews are inert. See VSCODE_VISUAL_MERGE.md.

### Standalone offline two-way visual report

```bash
node spectral-visual-diff-page.cjs LEFT.js.html RIGHT.js.html --left-source LEFT.js --right-source RIGHT.js --output NEW-review.html
```

Explicitly select two saved source/companion pairs and an exclusive new local
HTML report. The command prints a JSON receipt with output bytes, SHA-256 and
comparison identity. It refuses an occupied output (including input files),
unsafe/invalid/oversize input and input changes during generation. If a race
creates an uncertain new output, the receipt is refused; inspect it or choose
another filename. Do not redirect stdout into an input. The report uses the
same bounded inert visual renderer, source-only hunks, rich changes, context,
safe SVG/PNG/audio previews and attachment byte evidence as native review.
Generated branch labels use basenames, but source and annotation previews may
contain private information. Static snapshot: no live recheck, navigation,
export, remote connection or complete paging. Omitted counts and provisional
diagnostics are visible. Use the separate audit CLI or native review for further
examination. Share the file only intentionally.

### Exclusive offline Git visual report

Generate the same bounded inert two-way visual snapshot from local committed
Git objects (no checkout), or from a pinned baseline and explicitly saved
working files (no index or unsaved buffers). Output must be a **new HTML file
outside the repository and Git metadata directories**.

```bash
node spectral-git-visual-diff-page.cjs --repo ROOT --source program.js --companion program.js.html --left HEAD --right refs/heads/review --output OUTSIDE-REPO/new-review.html
node spectral-git-visual-diff-page.cjs --repo ROOT --source program.js --companion program.js.html --working --baseline HEAD --output OUTSIDE-REPO/new-working-review.html
```

Use exact repository-relative paths, including literal spaces or leading
hyphens. The output receipt binds the comparison ID, content/evidence hashes,
report byte count and SHA-256. Ref movement after pinned capture never retargets
a historical report. Saved working files and root identity are rechecked during
output creation; a late change refuses verified receipt. Occupied files, paths
inside the repository, redirected output parent and unsafe inputs refuse. No
fetch, filter, checkout, Git metadata change, source or companion writes.
Existing JSON/text and stdout-page commands remain available. New reports are
static, no live host actions, full paging or export. They can contain private
source, explanations, Git refs and repository-relative paths; share deliberately.


### Moved or renamed source and companion pairs (two-way review)

The conventional commands assume the same repository-relative pair at both
ends. When a source or companion moved, choose **Spectral Web: Compare
Moved/Renamed Pairs in Git History** or **Spectral Web: Compare Moved/Renamed
Saved Pair to Git**, also in Workbench under Review & merge. Independently
confirm the earlier/baseline source and HTML paths and both later/saved paths.
No rename heuristic is used; this is your explicit pairing. A path absent at
the selected revision, or a missing, dirty, unsafe or aliased saved file, is
rejected rather than fabricated. Navigation opens pinned read-only historical
source or the exact selected saved source; changes invalidate working review.

The same mapping is available in the offline Git visual report:

```bash
node spectral-git-visual-diff-page.cjs --repo ROOT --source "old/a.js" --companion "old/a.js.html" --left refs/heads/previous --right HEAD --right-source "new/b.js" --right-companion "new/b.js.html" --output OUTSIDE-REPO/moved-review.html
node spectral-git-visual-diff-page.cjs --repo ROOT --source "old/a.js" --companion "old/a.js.html" --working --baseline refs/heads/previous --right-source "new/b.js" --right-companion "new/b.js.html" --output OUTSIDE-REPO/moved-working-review.html
```

Use both right-path flags together, even if only one path changed. The review
displays declared relative paths and exact captured hashes and remains read-only
apart from optional new audit/report files. The cloud tests exercise real local Git and the
VS Code command/host harness; native desktop UI requires separate validation.


### Three-way history with independently moved paths

Choose **Spectral Web: Merge Moved/Renamed Pairs in Git History** (also
available in Workbench under Review & merge) when a common ancestor and its
two branches store the same logical source/HTML pair at different paths.
Confirm each pinned revision, then independently enter the common ancestor,
left, and right source/companion paths. All six files must be present as
verified committed UTF-8 regular blobs; no missing file or automatic rename
inference. The explicit common ancestor must be an actual ancestor of both
pinned branches.

Use the existing two-stage source/rich choices. Every choice manifest and
isolated export approval is bound to the exact path, commit, blob and content
evidence, not merely to coincidentally identical bytes. Source navigation opens
pinned read-only documents. The review and optional approved new-only export
never change Git, its index, working files or historical objects.

Offline examples:

```bash
node spectral-git-merge-review.cjs --repo ROOT --base BASE --left LEFT --right RIGHT --source old/a.js --companion old/a.js.html --left-source left/b.js --left-companion left/b.js.html --right-source right/c.js --right-companion right/c.js.html --page
node spectral-git-merge-export.cjs --repo ROOT --base BASE --left LEFT --right RIGHT --source old/a.js --companion old/a.js.html --left-source left/b.js --left-companion left/b.js.html --right-source right/c.js --right-companion right/c.js.html --choices FINAL-CHOICES.json --output-dir NEW_OUTSIDE_REPO --source-name output.js
```

Use exact IDs or fully qualified refs for BASE/LEFT/RIGHT; all four branch
path flags together, even if one branch retains the ancestor paths. Export
first returns an exact approval template; inspect and approve it using the
existing separate approval procedure. The native export has its own local
confirmation.

**Important scope:** path mapping does not rewrite the HTML envelope. If
renaming also changed preserved outer metadata (such as `sourceFileName`,
source URI or unknown outer markup), the existing outer-shell checks can
block the ordinary merge rather than silently stripping or rebinding it. The
separate native identity preview below handles its strictly recognized cases.
Output filename must match preserved metadata where present. No auto
checkout/apply or output path inference.


### Native renamed identity review (preview only)

For a real native Spectral save after a rename, four known outer identity
values may change even though the editor/metadata source and other outer
bytes are intact: title filename, editor `data-source-file`, metadata
`sourceFileName` and local `sourceUri`. Use **Spectral Web: Review Native
Renamed Identity and Merge (Preview)** (also in Workbench under Review &
merge). Select all three explicitly mapped pairs as above. The first screen
shows the three branch source identities and exact bound digests. Choose
one identity to enable the ordinary source then rich choices. A different
identity starts a fresh review and invalidates earlier choices.

The proof is deliberately narrow: exact native generator/head/editor
framing, a filename and decoded local file URI suffix consistent with the
selected committed repository path, exact remaining shell bytes, exact
source and unchanged editor fragment/rich inventory, and byte-for-byte
inverse for each normalized copy. It never resolves or opens the metadata
URI. Other shell, metadata, title or attribute variations fail closed
rather than stripping arbitrary bytes. The normalized output is an inert
preview; navigation opens the original pinned code. No audit/export,
checkout, source write, companion write or arbitrary command is authorized
by this preview. Source and rich choices remain bound to original immutable
Git evidence plus the explicit identity and normalized input proofs.

Offline preview (all paths explicit):

```bash
node spectral-git-relocated-merge-review.cjs --repo ROOT --base BASE --left LEFT --right RIGHT --source old/a.js --companion old/a.js.html --left-source left/b.js --left-companion left/b.js.html --right-source right/c.js --right-companion right/c.js.html --page
```

Download the relocation choices JSON at each stage, then rerun against
exact pinned revisions using `--choices relocation-choices.json --page`.
This command emits an inert page or JSON to stdout, not an approved
file output. Never redirect stdout into an original input file. It has
no export or audit mode. The graphical native test is still pending.

### Optional separately approved native relocation export

The read-only relocation preview command above remains unable to export.
For a reviewed new pair only, deliberately invoke **Spectral Web: Merge
Native Renamed Identity and Export Isolated Pair** (also Workbench). Make
all three identity/source/rich choices. Inspect the exact verified pair
and use Prepare export to new folder. Select an existing parent outside
the repository. The exact new directory and chosen original native
filename must be accepted separately in the final native modal. A changed
identity/source/rich choice, stale request, replaced parent or trust loss
invalidates the approval. No source, companion, HEAD, index or checkout
write; no audit operation from this panel. The selected historical URI is
preserved as metadata, never used as the destination or opened. The output
name must satisfy the existing portable filename policy and equal the
selected native sourceFileName.

For a CLI workflow, after completing the relocation review manifests, use:

```bash
node spectral-git-relocated-merge-export.cjs --repo ROOT --base BASE --left LEFT --right RIGHT --source old/a.js --companion old/a.js.html --left-source left/b.js --left-companion left/b.js.html --right-source right/c.js --right-companion right/c.js.html --choices FINAL-RELOCATION-CHOICES.json --output-dir NEW_OUTSIDE_REPO --source-name c.js
```

It writes nothing initially. Inspect the returned approval template,
explicitly approve its exact fields and rerun with `--approve APPROVAL.json`.
It binds original immutable history/path evidence, chosen native identity,
normalization and normalized inputs, all choices, annotation provenance,
source/companion hashes, portable output filename, external directory and
parent identity. A separate relocation receipt (original history, identity
proof and exact approval) is written last, using the existing guarded
exclusive byte-verified publication path. Ordinary Git merge approval cannot
authorize this distinct contract. Original active HTML is not sanitized;
inspect before opening a newly exported companion. Native Windows GUI
verification still pending.

### Explicit delete-versus-change conflict

When a branch deletes a stable-ID, atomic, source-neutral annotation and
the other branch changes its payload without moving its anchor/context,
three explicit alternatives are now available: ancestor payload, changed
payload, or the branch where the annotation is absent. The absent choice
is labelled as an actual deletion; it is never selected automatically.
Restore a retained payload into the missing branch only at the exact
ancestor-inverse gap or a unique two-sided raw gap; same-gap adjacent
restorations must share the exact ancestor skeleton position and preserve
ancestor raw order. Distinct converging gaps, touching other edits,
ambiguous anchors/identity, movement and unsupported markup refuse rather
than guessing. All source and retained/rich record bytes are verified.

The preview distinguishes explicit delete/retain construction choices
from the separate checklist of annotations actually retained in output.
Changing a choice hides the old proof until recomputed. The audit includes
explicit deletion evidence separately; the output checklist does not
pretend removed annotations were reviewed as retained output. Any isolated
export approval and receipt bind this exact proof in addition to the
existing choices/output hashes. A selected deletion never edits an
original file.

### Competing same-ID new annotations

When both branches independently add different payloads under the same
stable new annotation ID, a narrow explicit choice is supported only if
both are atomic, source-neutral, compatible kinds at the same unique
projected and exact ancestor raw gap. The ID must be absent from the
ancestor, and no other new annotation may occupy that projected point.
Each branch's gap is independently verified by removing its exact new
subtree and using whole-skeleton identity or a unique exact raw context.
Same-ID conflicts with other same-point additions, different raw placement
or ambiguous anchors stay blocked. The narrower disjoint-ID ordering
case is described below.

Choose the left payload, right payload, or the ancestor's absent state
(explicitly omit both competing additions). Neither payload is automatically
discarded or deduplicated. Final exact projection, inventory, selected
payload or absence, and original ordinal provenance are checked. Preview
labels the absent ancestor and shows the verified choice; stale choices
invalidate it. Retained output annotation checklist is separate from the
explicit competing-addition evidence, whose digest and decisions are also
bound into any new-only approval/receipt. No original file writes.


### Explicit order for distinct new annotations at one gap

When both branches independently add distinct stable-ID, atomic,
source-neutral records as a contiguous group at the same uniquely verified
ancestor raw gap, the visual merge offers **Omit both**, **Keep left only**,
**Keep right only**, **Keep both: left then right**, or **Keep both: right
then left**. There is no default order. Ancestor IDs must be absent, branch
IDs disjoint, projected source point exact, and both raw gaps independently
proved by exact stripping or unique raw context. Within each branch, its
own raw record sequence is preserved. This release handles one such collision group or multiple independently
proven distinct groups (up to 16 groups, 64 primitive conflicts, 16 records
per branch/group) without other competing rich conflicts. Unknown shared
ordering, converging gap, overlapping IDs, different raw/source gap or
source projection uncertainty still fail closed.

The new order alternatives are allowed only for the host-generated
hash-bound ordered group; a normal existing-payload conflict still
accepts ancestor/left/right only. Preview preserves all unrelated source,
rich payloads and exact retained order; chosen new IDs are traced back
to original branches. No silent deduplication or arbitrary path operation.
The audit includes selected sequence and omitted IDs outside the retained
annotation checklist. Any separately approved isolated publication binds
this proof in approval and receipt, including the native relocated
identity merge route. Actual Windows GUI test still pending.


#### Multiple independent addition order groups

Multiple disjoint projected points are supported only if each branch's
full set of contiguous newly added blocks can be stripped to a common
raw skeleton context and each group's ancestor raw gap maps independently
and uniquely, with no converging gaps and the same relative group order
in both branches. Each group gets its own five-way explicit order choice;
partial choices cannot produce a merged companion. The ordered list of
exact group IDs and original input/rebased evidence binds all choices.
An existing one-group choice retains its original binding/format. The
audit and guarded new-only receipt record each independently selected
sequence and omitted IDs, while other unresolved rich conflict types
mixed with multi-group ordering remain conservative refusals.

### Prepare older anonymous notes before branching

Old native note buttons can be anonymous. An edited anonymous note in
two branches cannot be safely identified by matching its changed text.
Spectral now offers explicit **Prepare Stable Note IDs in Common Ancestor**
from the VS Code Command Palette and Workbench → Review & merge.
Choose a saved common ancestor source and companion, then select the
eligible notes from the preview (no default selection). Choose a new
isolated folder outside the input folders and Git repositories. A
separate native approval identifies the unchanged source and exact
prepared companion hashes. The exported pair and verification receipt
are new files only; use this SAME prepared pair as the common base of
future branches. It does not identify already-diverged anonymous notes.

The candidate is bound to exact original source/companion bytes and
a complete ordered per-note choice manifest. Stable IDs are deterministic
domain-separated identities of that exact ancestor snapshot; existing
IDs, noncanonical payloads, explicit capture context and active legacy
event attributes are not reassigned. Verification checks the original
projection/metadata, every inventory record and placement, all untouched
payloads, exact added ID attributes, and the exact inverse. No automatic
save or live mutation; unsaved source and live rich editors are refused.
Original active markup and source URI/save metadata are retained, not
sanitized. This proves preservation of the data representation, not
behavior of arbitrary pre-existing scripts or CSS.

The local CLI equivalent is `spectral-note-identity-review.cjs --source
FILE --companion FILE.html`. Select notes by saving its `choiceTemplate`
to a separate JSON file and explicitly setting `assign:true`.
Rerun with `--choices FILE.json`; optionally add `--candidate-json` for
complete inert JSON. Preview writes nothing. Never redirect output over
an input. `spectral-note-identity-export.cjs --source FILE --companion
FILE.html --choices FILE.json --output-dir NEW_ISOLATED_DIR` returns an
approval template only; after inspecting the exact hashes, save that
template with `approved:true` to a separate file and rerun with
`--approve FILE.json`. Existing output and stale inputs refuse.

#### Optional compact Git display for stable anchor identities
To reduce diff noise when distant source edits shift every later
annotation's absolute line number, use the opt-in flag:
```sh
node spectral-textconv.cjs --compact-anchors "program.js.html"
git config --local diff.spectral.textconv 'node "/absolute/path/to/Spectralweb_vscode/spectral-textconv.cjs" --compact-anchors'
```
This is still display-only; the default converter is unchanged. A
stable-ID source-neutral atomic record at a unique exact normalized
source boundary with a unique previous/current/next-line neighborhood
uses the exact neighborhood hash, column and parent ID. A moved
annotation or changed nearby code changes the fingerprint. Repeated
neighborhoods, ambiguous mapping, anonymous/structural records, duplicate
editor IDs including hidden descendants and unverified layouts use the
ordinary projected coordinate display. The ordered inventory retains
all raw and semantic hashes, source line JSON and full editor/companion
hashes. This is intentionally not cross-version identity proof or a
merge authority. Use the full Visual Merge Review for actual selection
and assembly, and raw Git diff for applicable patches. No automatic
repository configuration.

#### Mixed order and unrelated stable atomic conflicts
A bounded mixed review can now compose the independently proved order
groups with disjoint stable ancestor payload-change or deletion-versus-
change conflicts. It deliberately uses two rich stages: first choose
each distinct order group, then apply choices to reveal the ordinary
stable payload/delete choices. The first stage normalizes only the
ordered addition blocks, verifies other raw records and anchors, and
the established ordinary review operates on the exact normalized
triple. The ordinary group IDs bind that exact stage digest and its
original prior input/order evidence. Changing any order clears all
ordinary choices and invalidates the older preview; reapply and select
fresh choices. Old stage IDs/forged choice manifests cannot assemble.
Other ambiguous, overlapping, moved, non-atomic, mixed same-ID new
conflicts remain refused. Original annotation donor ordinals and
payloads are traced through normalization, and final exact source
projection and selected order verified. The complete audit and separate
approved new-only export receipt bind both stage hashes/choices and
order/deletion evidence, including pinned renamed historical export.
Neither review changes an input, live editor, or Git checkout.
