# Annotate native Spectral HLT companions directly

AI handoff guide for spectral_on_barebones.tk and HLTdiff, 31 December 2026.

Use this offline workflow to build a reviewable native rich accompaniment to existing source. The compiler reads the unchanged plain file; foo.cpp.hlt is its native rich companion. HLT is **not HTML**. The native Tcl/Tk editor can display raster images (prefer PNG), notes, formatting and attachment/media controls. It **cannot render inline SVG**. Convert vector illustrations into real raster PNGs for I or EI image records.

## Give the AI this request

> Follow SPECTRAL_NATIVE_HLT_ANNOTATION_GUIDE.md for the exact source I supply. Preserve every compiler-visible byte. Study authorized local source/context and choose a worked example, invariant, or tricky control/data flow that helps a maintainer predict behavior. Parse any existing HLT as literal Tcl list data; retain existing human annotations, order, references, styles and embedded material. Produce a separate reviewable candidate. Add carefully positioned N/EN notes, selective source highlights and static PNG diagrams (I/EI); never put explanatory prose in T. Check the exact logical source projection and raw source SHA-256 independently. Generate data, not scripts; don't execute hooks or unknown code. Use a disposable mirror for HLTdiff and native open/save/reopen checks. Do not overwrite originals or publish anything. Report the candidate, placements, verification and limitations.

For example, illustrate an intersector using a PNG of two curves with tangent/curvature corrections, a note on a near-zero denominator, and the actual tolerance-dependent termination condition. Separate a deduction from an observed test. Don't clutter every line.

## 1. Preserve the source pair and dependencies

- Record raw source and existing HLT SHA-256 hashes; keep copies of both and referenced assets. Work in a disposable mirror, preserving relative paths. The canonical companion appends .hlt to the complete filename: foo.cpp → foo.cpp.hlt.
- If source and existing HLT do not project identically, stop for reconciliation first; never copy stale rich source over the plain file. An orphan HLT can create the suffixless source on explicit local rich Save, but that is intentional source creation, not annotation.
- Anchor additions using the current file, named function and unique nearby expression. Never guess the occurrence of repeated expressions. Preserve every source character, tab, blank line, trailing space, Unicode scalar, retained BOM and final newline. Do not reformat the actual source file.

## 2. Understand the native HLT grammar

HLT is a **flat Tcl list of alternating key/value elements**. Parse using llength, foreach {key value}, lindex, lrange; serialize using list and lappend. Never source, eval, subst, or otherwise execute HLT contents. Real Tcl list serialization handles literal brackets, braces, dollars, backslashes and Unicode; never hand-concatenate braces or use a regex to parse records.

| Key | Meaning |
| --- | --- |
| T | Literal source text. **Concatenate all T values in order to obtain the complete logical source.** |
| BG, DF | Document background and default font; preserve values. |
| P, E | Tk tag specification list, e.g. {ai_bound -background #fff2cc}. |
| S, /S | Start/end a literal named style span; preserve existing order and relationships. |
| N | Note file reference (a known local relative asset). |
| EN | Embedded note, canonical standard Base64 of UTF-8 bytes. Native restore creates a local note sidecar and N button. |
| I | Referenced raster image, e.g. assets/step.png. Native Tk cannot render SVG. |
| EI | Embedded raster image, preferably Base64 of real PNG bytes; native restore creates a photo and sidecar. |
| F, M | File/media references; preserve existing ones and explicitly authorize any new dependency. |
| EF, EM | Embedded file/media triplet {F extension base64} or {M extension base64}. |
| C, V, G, EC, EV, EG, EXT | Existing hook/metadata/external-reference records. Preserve as literal values; do not invent, run or activate them in this workflow. |

Unknown or incomplete tokens require review; strict native restore refuses unsupported records. Preserve old tags; add new unique ai_* names without reserved prefixes (e.g. hyperref_, target_, or native semantic metadata). Avoid -elide or other formatting that hides source. Do not introduce conflicting definitions for existing tags. For semantic image labels/metadata and passive references, use the shipped versioned helpers and specifications, not invented tags or digests.

### Minimal illustrative Tcl generator

```tcl
# Trusted generator code. Produced records are HLT data, not a script.
set note "n counts the number of active vertices."
set b64 [binary encode base64 -maxlen 0 [encoding convertto utf-8 $note]]
set records [list BG white DF {Courier 10} T "int n = 3;" EN $b64 T "\n"]
set styled [list BG white DF {Courier 10} P [list ai_count -background #fff2cc] S ai_count T "int n = 3;" /S ai_count EN $b64 T "\n"]
set withImage [list T "int n = 3;" I assets/count.png T "\n"]
# Each projects to exactly: int n = 3; followed by one LF.
```

Add a style only around existing verified characters. If a desired range crosses existing T records or style boundaries, preserve them exactly or choose a smaller safe range. Never add literal line numbers, explanation/caption text, or blank lines to T to make the layout attractive; add them inside the note or diagram. Use a real static local PNG with reasonable dimensions. For EI, validate the PNG by decoding it, read binary bytes and use binary encode base64 -maxlen 0 on those bytes. No SVG, data URL, HTML, script, remote content or Base64-encoded path. I can point to a verified local PNG relative to the document. Add a nearby note for accessible textual explanation.

## 3. Shipped offline annotation candidate utility

The release includes [spectral_hlt_annotate.tcl](../development_tools/JMWrap/spectral_hlt_annotate.tcl), a conservative Tcl 8.6 tool. Use it instead of hand-generating HLT for routine embedded notes and raster PNGs. It reads only explicitly named local files, treats HLT as list data, and creates an exclusive **new noncanonical** .hlt candidate beside the source. The source, original companion and input payload bytes are independently rechecked before and after writing. Existing native-logical HLT record values and their original order are proven unchanged apart from splitting the owning T record and inserting the planned EN/EI (plus only its optional verified semantic PNG tag group). There is no HLT execution, attachment path discovery, editor/server access or remote grant.

Create an anchor text file with the exact unique source excerpt, **UTF-8 without a BOM unless that BOM is itself part of the desired excerpt**, with no extra final newline unless the excerpt includes it. The excerpt can cross existing T records and styles. CRLF/CR in the excerpt is mapped to logical LF, exactly as the native source loader does. It is never trimmed. Prepare a separate UTF-8 note text file or real local PNG.

Run in PowerShell with the trusted shipped script path. For example, from a disposable workspace that has foo.cpp and foo.cpp.hlt:

```powershell
$tool = 'C:\Spectral\development_tools\JMWrap\spectral_hlt_annotate.tcl'
[IO.File]::WriteAllText((Join-Path (Get-Location) 'anchor.txt'), 'if (distanceToPlane > bestDistance)', [Text.UTF8Encoding]::new($false))
tclsh $tool --source .\foo.cpp --original .\foo.cpp.hlt --out .\foo.cpp.annotated.hlt --anchor-file .\anchor.txt --note-file .\explanation.txt --side after
```

For a PNG following a different verified unique excerpt, chain from the first **candidate**, not the original:

```powershell
tclsh $tool --source .\foo.cpp --original .\foo.cpp.annotated.hlt --out .\foo.cpp.annotated2.hlt --anchor-file .\diagram-anchor.txt --png-file .\diagram.png --side after
```

For a PNG that should carry stable semantic identity and accessible alternative text in HLTdiff and native semantic round-trips, optionally add **both** --image-id and --alt-file. The alternative-text file is literal single-line UTF-8 without a BOM or extra newline, at most 1,024 Unicode scalars and 4 KiB; no markup, control or directional formatting characters. Choose a stable ID unique within this HLT (ASCII letter followed by letters, digits, dots, underscores, colons or hyphens; at most 128 characters):

```powershell
[IO.File]::WriteAllText((Join-Path (Get-Location) 'diagram-alt.txt'), 'Pruning bound between query point and split plane', [Text.UTF8Encoding]::new($false))
tclsh $tool --source .\foo.cpp --original .\foo.cpp.annotated.hlt --out .\foo.cpp.labeled.hlt --anchor-file .\diagram-anchor.txt --png-file .\diagram.png --image-id prune-bound-diagram --alt-file .\diagram-alt.txt
```

The tool builds the shipped v2 rgba256 semantic tag around exactly the new EI record (not the source text), independently proves the inserted canonical PNG's decoded sample digest, and checks the actual semantic group and identity against the existing document. It refuses IDs already used by old v1/v2 image spans or even unused reserved definitions. The receipt includes imageId, alt, metadataVersion:2 and pixelSha256. Existing ordinary PNGs still work with neither option. The tagged-image native budget is at most 16 labelled images and 3 MiB combined verified image bytes; for old referenced images, the candidate tool conservatively reserves the full 384 KiB each rather than opening their referenced files. Existing malformed/unverified dependencies still need normal human review. This is native raster metadata, not SVG, markup execution or a remote grant.

If foo.cpp.hlt does not yet exist, replace the original argument pair with `--new`. This verifies that the conventional companion is absent and creates the requested **noncanonical** new candidate, never foo.cpp.hlt itself. Never use --new to discard an existing companion. Existing original and candidate must stay beside the named source to preserve relative asset context. The tool refuses to overwrite any file, including an existing candidate or canonical companion, and refuses an output symlink. To add further items, pass the previous candidate as the next --original with a newly named output. Do not open and Save a noncanonical candidate expecting it to update foo.cpp; its suffixless destination differs.

### Anchor and placement semantics

- `--side after` (default) inserts immediately after the last logical source character of the unique excerpt, inside or at the end of its owning T record and **before** every following old zero-width rich/style record at that boundary.
- `--side before` inserts immediately before the first logical source character of the unique excerpt, inside or at the start of its owning T record and **after** the preceding old records at that boundary.
- All preceding/following old atoms remain in their exact original order. Two repeated source occurrences, even overlapping, or an invalid scalar boundary cause refusal. This is exact source anchoring, not the Tk coordinate that counts embedded atoms. A successful JSON receipt reports `sourceIndex` (1-based line, 0-based Unicode scalar column, keeping the source BOM), `ownerPair`, `side`, `record`, `sourceUnchanged`, `originalUnchanged`, `logicalProjectionVerified`, and `existingRecordsPreserved`.
- Bounds: strict valid UTF-8 source ≤16 MiB, HLT / candidate ≤64 MiB and ≤500,000 pairs, anchor ≤64 KiB, literal nonempty note ≤16 KiB. PNG input ≤384 KiB, width/height ≤2048 and ≤1,048,576 pixels. PNG requires trusted local Node for the shipped fixed preflight/decoded-pixel proof; only real static PNG is accepted, including a proof that original and canonical embedded PNG decode to the same RGBA pixels. The note route also works with Tcl alone; it reports optional SHA-256 fields when the fixed local helper is available for files ≤4 MiB. Missing hash fields are not claims of a hash; independently compare with Get-FileHash regardless. The primary checks are exact raw byte equality.
- Old HLT is read as the native loader's **logical** list, so physical HLT serialization whitespace may differ in the candidate. Old plain source and original HLT bytes are unchanged. Existing opaque/attachment records and styles are preserved as literal values; their dependency paths and image contents are not read or activated. Structural/base64 and semantic image-span shape are checked, not full old dependency rendering. Conflict-like HLT lines, malformed/unknown tokens, invalid spans, projections or encodings require human review first.
- A nonzero exit or missing successful JSON receipt means refusal or unconfirmed candidate. A late failure can leave an isolated output for inspection; never treat it as verified or automatically retry/overwrite. Re-read current source and original before planning again. No source or original rewrite is attempted.

Adopt only after the review below: put a copy of the approved candidate under foo.cpp.hlt beside the exact copied foo.cpp in a **second disposable workspace**, including all relative assets, and open/save/reopen that conventional pair. Native Tk rendering and HLTdiff review are separate from this tool's byte/material proof.

### Batch an AI walkthrough into one candidate

Use `--plan-file` to send one strict UTF-8 JSON document (no BOM) instead of the individual anchor/note/PNG file arguments. Plan version 1 accepts 1–32 unique IDs, with at most eight PNG items and at most 1 MiB total JSON. Each item has an exact literal source anchor, an explicit side, a kind, and exactly one literal payload. Paths, commands, extra fields and duplicate JSON keys are forbidden; a PNG item contains **the actual standard Base64 PNG bytes**, not a path or data URL. For example:

```json
{
  "version": 1,
  "items": [
    {
      "id": "pruning-bound",
      "kind": "note",
      "anchor": "if (distanceToPlane > bestDistance)",
      "side": "before",
      "text": "The plane distance is a lower bound for the opposite subtree."
    },
    {
      "id": "best-distance-update",
      "kind": "note",
      "anchor": "bestDistance = candidateDistance;",
      "side": "after",
      "text": "This changes the radius used by subsequent pruning decisions."
    }
  ]
}
```

The example anchors are illustrative; derive uniquely occurring excerpts from the actual current source. To include a diagram, use the same id/anchor/side fields with `"kind":"png"` and `"base64":"..." ` replaced by the full canonical Base64 encoding of the local real PNG bytes. Do not add a text or path field to a PNG item. Optionally include a literal "alt":"Short accessible diagram description" on a PNG item only. Its manifest ID then becomes the persistent v2 image identity, with the same exact pixel proof/collision and conservative aggregate budget as above. Without alt, retain the plain embedded PNG behavior. Make a separate note item at the same anchor for longer explanation. Generate the JSON with a real serializer, not string concatenation. The plan's literal note text encodes exactly to UTF-8; raw JSON escapes are not executed. The tool performs independent static PNG decoded-pixel verification.

```powershell
tclsh $tool --source .\foo.cpp --original .\foo.cpp.hlt --out .\foo.cpp.walkthrough-candidate.hlt --plan-file .\walkthrough.json
```

For a source with no canonical companion, use --new instead of --original. Do not combine a plan with single insertion options. All requested anchors are resolved against **one** immutable logical source and all payloads are verified before the one candidate is written. The actual HLT is traversed in source order; repeated items at the same cut within a T owner retain manifest order. At a shared source offset across T owners, the before/after owning-token rule above determines the order relative to the old rich atoms. The JSON receipt lists each ID and verified scalar sourceIndex/side/ownerPair in manifest order. IDs identify receipt items; only a PNG with explicit alternative text also persists its ID as a verified v2 native semantic image identity. One invalid item refuses the whole plan, without a partial adoption; if a late input change leaves an isolated output, do not adopt or overwrite it. The exact source, original companion and plan bytes are independently checked, candidate read back, and the original list reconstructed by removing only the specifically planned inserts. Optional planSha256 uses the fixed local SHA helper; independent raw byte checks remain authoritative.

The manifest need not be sorted. For example, if three distinct exact anchors lie on one original T source line at columns 12, 3 and 7, the plan may list them in that order. The tool resolves all three against the untouched source and writes the earlier material first; it does not count the zero-width native notes/PNG as extra source characters. Two items at exactly the same T cut appear in manifest order. For this direct HLT workflow use the literal unique anchors and sides, not numerical SIP indices or offsets into the progressively generated HLT.

This approach gives a local AI a repeatable way to propose a complete walkthrough rather than rebuilding the HLT from scratch. It is deliberately a reviewable **candidate**, not a live editor command or a compiler-input change.

## 4. Review, render, verify

1. Compare raw source SHA-256 before/after (PowerShell: Get-FileHash -Algorithm SHA256 -LiteralPath .\foo.cpp). Raw bytes must match. Separately compare the concatenated T projection to strict UTF-8 source decoded with CRLF/CR mapped to LF, keeping any BOM and final newline. This is the native loader's logical view, NOT permission to rewrite physical bytes.
2. Verify original HLT and assets remain intact. Inspect every candidate record, preserved annotation/order, tag definitions, exact Base64 roundtrip, PNG decoding and dimensions, stable semantic image ID/alternative text when supplied, and local dependency paths. Do not activate C/V/G hooks or dereference external references. Treat existing unsupported dependencies as a review item.
3. Use HLTdiff to inspect the original and candidate with the correct relative asset contexts. Review visual changes and plain source separately. If a conflict or an unrendered block appears, do not normalize or discard the rest; review explicitly.
4. On the disposable conventional pair, open the named source via spectral_on_barebones.tk. Inspect N buttons, note text, highlights, PNG placement and existing rich objects. Native rich Ctrl+S, close, reopen, then compare source hash again and inspect the companion semantics. Restored embeds can generate local sidecars; preserve them when moving the pair. Do not demand byte-identical HLT serialization after a native Save if rich semantics are identical.
5. Adopt after human review using a deliberate rich editing workflow or backed-up replacement. Recheck originals against their captured hashes immediately before adopting; if changed, re-plan rather than overwrite a newer document.

Return the candidate filename, source and old HLT hash comparison, annotation counts and exact anchors, new assets, visual/semantic results, and any uncertainties. Physical Native Tk GUI testing is distinct from headless data checks; say explicitly if unavailable.

## Related workflow

SPECTRAL_NATIVE_SIP_ANNOTATION_GUIDE.md describes live, authenticated note insertion. SPECTRAL_CODE_WALKTHROUGHS.md describes the separate HTML editor workflow, in which inline SVG is supported.

### Review the candidate in native Spectral

In recent builds, Navigation → **Inspect annotations (read-only)** shows counts and actual native Text locations of notes, raster images, files, media and hooks in the opened candidate. Locate only navigates to a verified cell; it neither opens an attachment nor activates a hook. Refresh after a document change. Native Text positions include embedded objects, so do not substitute them for SIP source offsets. Review note content separately using the human-operated N button, and still verify the exact compiler-source projection and raw bytes.

The native annotation navigator also offers **Preview Note** for an explicitly selected ordinary N mapped to a verified regular .txt file within the named document folder, up to 64 KiB exact UTF-8. It refuses outside/relative/symlinked/non-note/oversized/invalid paths and stale mappings, shows plain text in a read-only pane (control characters escaped), and never opens the attachment itself as an executable/editor or changes source. Use native N buttons separately when you intentionally trust a note that is outside this conservative preview.


For a native raster carrying a verified semantic v1/v2 tag, select its image row and click **Inspect Image Label**. This explicitly inspects only the selected registered live Tk photo (bounded in memory) and its exact inert one-image tag span. It independently proves canonical transport (v1) or decoded RGBA (v2), shows literal ID, alternative text, dimensions and digest in the read-only pane, and rechecks the live photo/tag/editor before presenting the snapshot. It never opens the mapped backing file or changes the document. An ordinary unlabelled image, malformed/duplicate/stale metadata, changed pixels or oversized photo refuses; it does not guess a label. Listing and Locate still read no image bytes. Physical native rendering remains a separate review.

## Native end-to-end review showcase

Try the fully synthetic `development_tools/JMWrap/hltdiff_demo_ai_human`
fixture. It uses the actual batch CLI above for two embedded notes and
one readable PNG, while the human changes the input guard independently.
Launch `launch_hltdiff_ai_human.bat` from JMWrap (or the corresponding
shell launcher). Review L for the human hunk, R for the AI walkthrough;
inspect the merged raw/rich view, and confirm the exact human source and
four notes plus one PNG. Save a distinct result, never overwrite the
branch inputs. See the fixture README for the explicit rich-first native
save test in a disposable mirror.
