# Source-neutral styled explanations (experimental)

The separate **Spectral Web: Start SIP Explanation Session** enables
native notes, restricted static SVG and styled-text at the already
verified source-space index/line/scalar targets and editor start/end.
The separate **Start SIP Explanation + Save Session** adds only normal
current-name rich companion Save when disk source is confirmed exact.
Default Note and Diagram sessions remain narrow. No automatic grants;
local modal discloses the scope and the existing stop command revokes it.

## Why this is a card, not a styled source span

Ordinary HTML spans can contribute to compiler-visible source even
when they are non-editable. Instead lib/sipStyledText.js constructs a
closed, source-neutral SVG card using the existing certified projection
boundary. It stores the full literal text in a description and each
line in its own SVG text node, with fixed baseline positions and generous
bounded dimensions. The SVG literal is host-generated: raw text and
style are never interpreted as HTML, CSS, JS, Tcl or a font expression.
The same typed SVG construction/validation in the host and actual
webview handler verifies exact markup before mutation. The exact
source and raw source projection must be unchanged. The receipt
recompiles the same original typed payload rather than trusting the
webview's text or tree. Any unsafe item refuses the entire batch.

## Accepted subset

- 1–24 LF-delimited lines, at most 72 Unicode scalars per line; nonempty,
  not entirely blank. ASCII spaces and ordinary Unicode letters, marks,
  numbers, punctuation and symbols. Preserve literal angle brackets,
  ampersands, quotes, repeated/leading/trailing spaces and blank lines.
- Reject CR, tabs, non-ASCII spaces, controls, format/bidi override
  characters, unpaired surrogates, noncharacters, unsupported styles
  and oversize inputs instead of rewriting text.
- Optional exact boolean bold, italic, underline and monospace flags,
  and foreground/background #RRGGBB. Defaults are #222222 and #FFF8D8;
  minimum contrast 4.5:1; reject instead of silently changing colors.
  Generic sans-serif or monospace at 14 SVG units. Fixed geometry is
  not browser font measurement: actual platform font fallback/shaping,
  scaling and complex typography still need native visual checks.
- Static SVG text/tspan only: exact white-space="pre" (no other
  white-space values), text-decoration="none" or "underline". No raw
  CSS/style, refs, external resources, or active markup.
- As with diagrams, the generated opaque root ID is collision-checked;
  exact same-position request order and one undo entry. In persisted
  Spectral HTML this is an SVG annotation, not an editable source span.
  Semantic review recognizes its exact subtree hash and native SVG
  thumbnail; source-only copy omits **both** description and visible
  lines. No new companion format or schema version.

## Tests and limits

Run node test/run-tests.js, python test/audit-sip-styled-text.py,
and from JMWrap node test_sip_tcl_client.cjs. The Node and Tcl CLIs
require actual advertised capabilities; generated identity count and
zero source bytes are verified. Actual provider/host mocks plus extracted
production webview transaction in a DOM model check mixed indexed
insertions, denied grants and invalid style/content, one undo entry,
source-neutrality, clean-source Save with BOM/CRLF/Unicode disk fidelity,
exact normal reopen and recoverable external companion conflict.
Independent XML/HTML audit covers 16 flag combinations, four high-contrast
palettes, literal text and whitespace, abusive input and three actual
kdtree source positions with all previous rich content retained. Semantic
diff and reconciliation tests distinguish literal/style and source changes.
Optional browser fixture exercises actual namespace DOM, computed
typography, literal line structure and undo; native Windows/Chromium
verification is still pending unless that optional suite actually runs.
Tcl/Tk native editor integration remains separate; its local headless
mock listener is note-only despite the interoperable Tcl CLI.

See the shared Spectral-AI-Command-Client-Guide.md for copyable JSON
templates and CLI operations. No new runtime support for arbitrary HTML,
source changes, byte or editor-space positions, media or asset staging.


## Text-review evidence (follow-up)

The review-only recognizer accepts the subtype only by extracting its
literal description and fixed typography, recompiling the entire
canonical original SVG using the original ID, and requiring exact raw
subtree equality. Generic, altered, ambiguous or spoofed diagrams
remain SVG-only records. Canonical cards retain SVG kind, identity and
raw hashes and expose bounded styledExplanation text/style evidence
in inventory, itemView, original branch overview and output provenance.
The two-way visual diff displays exact source-neutral explanation text
via textContent, style flags/colors, literal versus style change summary,
search and safe thumbnail; it never renders the original payload.
The native three-way overview, conflict alternatives, source-context
evidence, decision cards, verified merged output and searchable output
provenance display the same exact text/style metadata via textContent;
branch and merged overview search includes that evidence,
with ancestor comparison distinguishing literal changes and changed
style flags. Standalone offline merge review shows literal text and
style without rendering original active media. Native decision display
data is capped to 80 prioritized entries with honest total/omission
count while all actual conflict choices remain complete. Real host/VM
three-way tests confirm exact final export and unchanged originals;
optional actual desktop fixture tests style/text choices and search.
All nine explicit source/rich choice combinations in a styled conflict
fixture preserve exact card subtrees, an independent styled edit,
source and companion bytes, and explicit branch provenance.
