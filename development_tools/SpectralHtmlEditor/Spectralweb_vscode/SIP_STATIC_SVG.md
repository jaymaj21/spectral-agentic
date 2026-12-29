# Static SVG insertion safety and source-neutral preview

28 Dec 2026, 11:00 and 11:30 development passes. The strict validator
and exact source-placement layer now drive an experimental live SVG
transaction in VS Code. SVG is advertised only by the separately
disclosed local Diagram Session or Diagram + Save Session (also the
separate Explanation variants). Default
Note sessions remain unchanged. Native GUI parity is pending.

## Why static diagrams next

SVG gives an AI a scalable, editable way to explain program invariants,
data structures, geometry or flow. It should remain actual Spectral SVG
in the editor carrier, not compiler-visible comments, a remote image,
or a screenshot. Existing Spectral DOM projection already excludes SVG
and identifies stable media roots. The same source-index boundary proof
used for notes can place SVG beside a source location without altering
any source byte. The typed path avoids the legacy evaluator and avoids
raw HTML/DOM parsing of a received SVG string.

Full dirty-source remote Save is deferred until native VS Code save
participants and conflict/permission prompts can be verified. The
document.save grant in the current Note + Save UI explicitly permits
only the confirmed clean-source workflow; no silent widening. A dirty
named source can invoke local format-on-save, will-save extensions,
encoding changes or a conflict dialogue, and a mock cannot establish
that the host will avoid those. The existing guard continues to refuse
it; normal human Ctrl+S remains available. Move forward on the
source-neutral rich formats rather than weakening that boundary.

## Accepted subset

media/sipStaticSvg.js (shared through the Node lib/sipStaticSvg.js wrapper) implements a strict bounded data parser; exactly
one closed SVG root, canonical SVG namespace, no external loading,
no DOM or evaluation. Finite viewBox (positive width/height) or bounded
explicit dimensions required. Optional XML whitespace; XML declaration,
DOCTYPE/entity definitions, processing instructions, comments,
CDATA, namespace prefixes and unknown entities refused. Only basic
geometry and literal text: svg, g, rect, circle, ellipse, line, polyline,
polygon, path, text, tspan, title, desc. Containers and text hierarchy
are checked. Quoted literal attributes, case-sensitive, no duplicates.
Common presentation attributes: literal fill/stroke colors, bounded
opacity, width, cap/join/dash, fill-rule, numeric transform. SVG path
commands M/L/H/V/C/S/Q/T/A/Z (and lowercase) with arity, finite bounded
geometry and binary arc flags. Explicit numeric whitespace/comma
sequences for points/viewBox/transforms; simple text font-family
sans-serif/serif/monospace, weight/style, bounded size, anchor/baseline.
Finite numbers and limited transform count/magnitudes, no arbitrary
CSS. Text decodes XML five named entities and scalar numeric references,
then serializes as literal escaped text. Newlines normalized.
The source SVG cannot supply any IDs; the checked SIP payload ID is
the only root ID, with fixed role=img, literal aria-label and
contenteditable=false. The live adapter allocates optional anonymous IDs locally and verifies
collisions against the entire live DOM.

Rejected: scripts, foreignObject, image/use/link/href/remote references,
event attributes, CSS/class/style, SVG animation, filters, masks,
clip paths, gradients, patterns, arbitrary application controls and
unknown tags/attributes. No fallback to active/raw SVG or HTML.
Reject unsupported diagrams explicitly; future static subsets may
add local ID/reference or gradient functionality only with bounded
validation and uniqueness. No promise to accept every SVG exporter.
Caps: 256 KiB input UTF-8, 2048 nodes, depth 24, 32 attributes per
element, 20k cumulative geometry numbers, 32 KiB text, per-path
length, 8 transforms per element, bounded numbers and size.
These are resource guardrails, not a proof of render-time performance
against all pathological geometry or hostile local style context.

## Offline exact placement oracle

prepareStaticSvg(payload, assignedId) returns typed tree, stable ID and
canonical inert SVG markup; the tree is intended for later fixed
createElementNS/attribute/TextNode construction. Never attach received
markup or use arbitrary dynamic property/method names. Host can
independently reconstruct exact expected serialized SVG, including
label and ID, from the typed request. Native SVG serializer parity
still needs actual GUI testing.

lib/sipStaticSvgPreview.js previewStaticRichBatch accepts bounded mixed
native note/static SVG payloads (assigned IDs), one source/fragment
revision, exact source-space indexes, structured source target or true
editor edges. Existing IDs including media descendants checked, stable
same-position request order, before/after rich affinity via existing
source planner. Raw expected candidate is original carrier plus only
new elements, then inert reparsing confirms raw omitted projection
identical and new identities present. No source/companion file write.
Strict total inserted markup budget 2 MiB. The offline oracle may
refuse legacy ambiguous layouts rather than guessing. The preview itself is read-only; the live adapter now consumes the
proof without widening the note-only sessions.

## Live SVG transaction (experimental)

New local commands Start SIP Diagram Session (notes and static SVG only)
and Start SIP Diagram + Save Session (same plus clean-source current-name
Save). Explicit local modal disclosures; the existing Note Session /
Note + Save Session do not advertise SVG. The fixed session dispatch
checks payload kinds and exact base revision. Host assigns missing IDs
with crypto (spectral-media- prefix for SVG, spectral-note- for notes),
uses the offline mixed preview to prove raw projection/IDs/placement,
sends only trusted typed tree and assigned ID to the webview (no raw
received SVG string). Ordinary edge-only notes retain prior compatibility;
mixed diagrams require certified projection even for editor edges.

The exact same closed parser and additional validatePreparedTree
function ship as a browser-safe IIFE and CommonJS wrapper. Independent
typed-tree validation rejects unknown fields, root metadata, nested
IDs, bad elements/attrs/geometry/limits, and checks canonical values
before creating any SVG DOM node. The fixed renderer uses createElementNS,
setAttributeNS for fixed xmlns, allowed literal setAttribute and
createTextNode. No DOMParser, innerHTML, script execution or generic
remote selector. Refuse detached native outerHTML disagreement before
mutation. Preflight whole batch against actual DOM IDs and trusted
source anchors, stable request order at equal raw offsets, descending
Range/parent insertions, one undo, no source-selection deletion.
Webview verifies exact cleaned markup plus unchanged source projection;
host independently reconstructs expected from original typed payloads
and returned IDs (including assigned IDs), reparses raw projection,
verifies source identity/version; correlated late mixed receipt uses
original proof context and recovery only. No implicit save or generic
source change. Separate clean-source Save persists canonical new SVG
companion with source bytes unchanged; actual provider's normal
companion loader retains exact SVG markup.

Native browser parity test added, not executable in cloud. Some valid
literal inputs may be conservatively refused because native serializer
escapes them differently; no false acknowledgement or unsafe fallback.
Next: native GUI testing when available, then more typed rich payloads
and structured Tcl/Tk. No dirty-source Save expansion.

## Tests

Five new JS groups: canonical static tree, hostile/malformed inputs
(refuse script/foreignObject/external resource/events/CSS/namespaces/
entity tricks/IDs/nesting), finite geometry/arity/budgets, mixed
source-index note/SVG exact projection/order, actual shipped kdtree
all original payloads preserved. Independent Python/lxml audit:
256 deterministic static diagrams with actual XML parse of every
typed tree/attribute/literal label; 35 independently generated hostile
cases refused; three actual kdtree insertion anchors independently
measured in parsed DOM, all original 24 note and 21 SVG subtrees
retained, raw source projection and carrier outside inserts exact.
Two further groups: actual host/real CLI/production webview mixed indexed
transaction and local malicious typed tree refusal; shared prepared-tree
validator adversarial tests. Existing provider tests extended with separate
local diagram/save grants, actual CLI persistence, exact normal reopen,
late mixed SVG/note recovery. Native browser namespace/one-undo parity
case included but unavailable in cloud. No native GUI claim.


The styled explanation compiler uses the same parser and typed DOM
validation. Two narrowly allowlisted text/tspan presentation
attributes are now supported: white-space="pre" and
text-decoration="none" or "underline". All other CSS and
arbitrary values remain refused. See SIP_STYLED_TEXT.md for the separate
local grant, exact literal source-neutral checks and remaining native
GUI limitations.
