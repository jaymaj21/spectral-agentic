# Exact source-index and serialized rich-anchor proof

28 December 2026, 09:30 and 10:00 development passes.
This is an implemented **offline mapping and receipt-planning layer**.
It is now wired to the experimental live SIP/1 native-note transaction.
The active VS Code listener advertises editor-edge, source and index in
source space; source-byte remains offline only. Use source/index targets
only when hello advertises them; actual native GUI parity is pending.

## 1. Exact coordinates, not legacy normalized indexes

lib/sipSourceAnchors.js exactCoordinates(source) accepts the agreed
source targets: compact index (1-based line, 0-based Unicode scalar),
source line/column, and UTF-8 byte offset in the authoritative source
string. Examples: 2.3, 2.end, 1.0, end. CRLF counts as one separator;
CR and LF are also handled, a final newline creates an empty final
line, no imaginary Tcl sentinel. Tabs are scalars, an astral
character is one scalar and two UTF-16 code units, combining marks
count individually. Byte offsets exclude an encoding BOM when it is
not in the authoritative text; no byte offset splits a UTF-8 scalar
or CRLF. Actual file encoding must be verified before live adapter
advertises source-byte for unsupported encodings. Reject out-of-range,
arithmetic/index expressions, wrong space, nonintegers, invalid
Unicode or missing explicit rich affinity. No clamping.

Each answer has exact line, column, source utf16Offset and UTF-8
byteOffset. Analysis budget: 500,000 UTF-16 units of source and raw
editor projection, existing balanced HTML parser budget 16 MiB,
300,000 tokens and nesting <=128. A per-anchor-planner boundary
work budget of two million traversal/decode steps prevents repeated
large-node processing. Fail closed at these limits. These limits can
be revised with actual larger-document benchmarks.

## 2. Two mapping proofs

createSourceAnchorPlanner(source, editorFragment).resolve(target)
first parses balanced editor markup as data, computes raw compiler
projection (before legacy normalization), checks it matches the
authoritative source after renderer normalization, then chooses:

- **exact-raw-eol**: if raw editor projection equals the whole exact
  source after EOL-only CRLF/CR -> LF normalization, direct sequential
  source origin proof. Even leading/trailing spaces, tabs and blank
  lines that the old normalized projection would discard are
  unambiguously represented and can be addressed. Editor raw offset
  accounts for CRLF pairs. projectionOffset is null when a unique
  normalized coordinate does not exist; no guess about hidden data.
- **unique-normalized-origin**: if raw editor representation differs,
  use the established projectionOrigins maps on both sides. At a
  source boundary both adjacent raw origin endpoints must coincide
  with the requested offset, and the corresponding editor raw
  projection gap must also be zero-width. Otherwise
  UNMAPPABLE_TARGET, not invented positions within removed indentation,
  trailing whitespace, collapsed blank runs or synthetic EOLs.

The second stage uses createEditorBoundaryIndex(fragment) in
semanticRichDiff.js. At an exact raw projection boundary it maps
one certified safe literal text-node boundary (including known
encoded entities and astral boundaries) or parent child boundary.
An interior text point includes serialized tree path, DOM-compatible
textUtf16Offset, decoded length/hash and exact rawHtmlOffset. At
coincident formatting boundaries choose the unique outermost valid
parent. At a contiguous group of atomic rich siblings (notes, SVG,
images, audio, etc.) explicitly choose before first or after last;
all existing siblings retain their exact order and markup.
Multiple groups, opaque comment/empty wrapper, noneditable/hidden
or nested interactive/unsafe contexts, invalid table/list direct
parents and malformed projection reject rather than guess. Existing
duplicate IDs are preserved and never used as anchors; new note
IDs cannot collide with any existing ID, including SVG children.

## 3. Independent expected output / no DOM access

previewSourceNoteBatch(source, fragment, items) is an inert host-side
receipt oracle for one batch of typed native notes with assigned IDs.
Plan all coordinates in the same input revision, order positions
by raw HTML offset and equal-position notes by request order.
Construct deterministic inert native button markup (shared
sipNativeNote.js), insert only at certified serialized offsets,
reparse and verify *raw* compiler projection unchanged (not merely
normalized projection), so all original rich carrier bytes survive.
Reject any invalid/nonliteral text, unverified position, conflicting
ID or unsupported label before returning a candidate. No files
written; no browser execution. A serialized tree path is **not a
live DOM proof** and not an exposed arbitrary selector/remote handle.
The active SIP adapter now uses the same planner and an independent
receipt check for indexed/mixed transactions.

Tests: 10 groups with >4096 deterministic independent JS boundary
round-trips, CRLF/Unicode/tab/combining, exact-vs-lossy whitespace,
entities and astral raw offsets, atomic sibling affinity, unsafe
parents and opaque ambiguity, whole batch refusal and bounded analysis, actual shipped
kdtree (5 selected positions, all 24 existing notes and 21 SVGs
retained exactly). Actual kdtree source end may be unmappable due to
additional renderer-only whitespace. Use true editor-edge end only
if the human intends that distinct location; do not silently replace
a failed source index. Optional Python/lxml audit independently
checks 4742 source coordinates and actual note offsets in the
parsed editor div, exact existing assets, raw projection and exact
original carrier; synthetic entity/astral, before/after group and
represented hidden-whitespace cases. lxml fragment parser itself can
discard leading whitespace before the first tag; audit uses the
actual editor-div context instead.

## 4. Live integration (implemented; native GUI pending)

Host resolves all indexed targets in one fresh authoritative source and
cleaned HTML snapshot. The fixed bridge sends only trusted typed anchor
descriptors, never arbitrary remote selectors or raw insertion markup.
Mixed editor-edge and indexed targets are allowed. Actual webview
validates expected source projection, full HTML and monotone epoch,
maps clean serialized paths against live children, ignoring only the
transient classes removed by the rich serializer and empty text nodes.
Adjacent text nodes are grouped, including those separated by removed
transients. Text-cluster UTF-16 offsets are checked against actual
length and cannot split a scalar; raw CR in a live text cluster is
conservatively refused (no ambiguous normalization). Structural
child boundaries resolve to existing live parent and sibling.
No source-space use of lossy rangeFromIndex.

All positions and IDs are preflighted. Group same raw HTML offset in
request order, apply groups descending by raw position using fixed
Range.insertNode or parent.insertBefore; no selected range is deleted.
Require exact original clean HTML plus deterministic native note
markup, unchanged plain projection, and changed epoch before one undo.
On local failure remove only new nodes; if a mutation occurred and
epoch differs, session treats outcome as uncertain. Host separately
reconstructs expected HTML, parses before/after, verifies raw projection
and exact source version/hash; verified late receipt remains recovery
only. Ordinary stale messages cannot overwrite the acknowledged rich
draft. No source edit or auto-save. Note insertion within existing
selection may adjust browser Range endpoints; no promise of exact
selection semantics for interior groups until native GUI testing.

Tested actual production host adapter, extracted webview handler with
independent small DOM model, real loopback and dedicated Node CLI.
Tests include adjacent text with cursor transients, entity and astral
boundaries, descending multiple groups, same-point order, rich affinity,
mixed edges, malformed path preflight, whole batch rejection and local
projection rollback, exact independent receipt. Native browser parity
case included but unavailable in cloud. No source-byte grant until
authoritative byte encoding is certified; editor index space, inspect,
other payloads remain pending. Separately granted current-name Save is
now implemented for confirmed clean source; see SIP_RUNTIME.md.
