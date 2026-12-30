# Spectral Insertion Protocol (SIP/1)
**Revision 2 base design plus additive revision 3 source proposal · web/VS Code and Tcl/Tk**

Revision 2 incorporates Jayanta’s two refinements: a current-name Save command equivalent to Ctrl+S, and familiar Spectral/Tk index strings such as `2.3`, `2.end`, and `end`. The wire protocol remains version 1. The experimental Node client and VS Code native-note/index, static-SVG and bounded styled-text subset with optional clean-source current-name Save are implemented. Tcl has an independent strict typed JSON/schema validator and dedicated structured CLI for that tested live subset; the authenticated Tcl session and bounded loopback transport have been tested with a headless note-only mock adapter; the default-disabled experimental native Tk note, separately granted current-name supported passive companion Save, and distinct passive-reference-only adapters are tested in the headless application model with actual loopback and real Node/Tcl clients; physical native GUI remains pending. The wire protocol version remains SIP/1.

## 1. The entire purpose of the interface

A client should be able to insert **any supported content, at any precisely identified position in the current Spectral document**, either into the compiler-visible source or into its rich, source-neutral explanation layer. It should not be able to *run a program in Spectral*.

That is a powerful document-composition primitive. An AI can insert a note beside an invariant, an SVG diagram between two code regions, a complete formatted explanation after a section, an audio/video recording or downloadable asset at the end, or new literal code at a known source location with highlights and explanations attached. The editor retains authority over placement, interpretation, safety, undo and persistence.

The prototype already exposes useful insertion primitives and two transports:

- **VS Code / web:** `insertHtml(index, filename)`, `insertHtmlString(index, html)`, `insertTextFromFile(index, filename, highlight?)`, element IDs, source and rich indexing; the loopback command server passes received JavaScript to an evaluator.
- **Tcl/Tk:** `spectral_on_barebones.tk` sources `spectral_cmd_server.tcl`; that server dispatches received strings through `uplevel #0 $script`. The editor already has text, note, image, media and file insertion routines.

SIP/1 replaces the remote evaluator, **not the underlying editor functions**. Both implementations accept the same language-neutral data messages and call specifically registered internal operations. It is not an RPC interface to arbitrary JavaScript or Tcl functions. Existing interactive developer tooling is separate from this network boundary.

### Design limits

| Allowed | Not a SIP/1 command |
|---|---|
| Open an already user-authorized insertion session | Open arbitrary files, browse directories, access another document |
| Discover granted capabilities and optionally locate positions in this document | General DOM queries, selectors, access to tools or other applications |
| Insert literal source with an explicit source-insertion grant | Evaluate JS/Tcl, execute source, run shell commands, install/load plugins |
| Insert rich explanations, diagrams, styles, notes, media, inert attachments | Replace/delete content, change preferences, invoke arbitrary editor actions |
| Stage bytes solely for an insertion | Read files on the host, fetch URLs, start servers, write arbitrary paths |
| One insertion transaction, with editor undo; optional normal Save of the bound current named file | Save As, arbitrary file paths or contents, clipboard access, open URLs |

The two tiny read-only operations are for locating an insertion; not general remote control. A caller without a read grant can still insert using locations provided by the user. The only persistence command is **Save**, equivalent to the editor's normal Ctrl+S for this bound named document and its normal rich companion(s). It cannot choose a path or supply contents. A separate local Save grant enables it. **A source change accepted into the buffer may also be saved by the editor's ordinary autosave setting.** The local source-insertion consent must explain that; insertion itself does not issue a save command. A rich-only insertion must never alter source.

---

## 2. Transport and envelope

Use the existing interoperable TCP framing: **one UTF-8 JSON object followed by one literal NUL byte**. Responses use the same framing. No evaluation, interpolation, script parsing, or fallback to the old string protocol.

- Server is off by default. The user starts an insertion session explicitly for one open document/editor. Bind to loopback only (`127.0.0.1`, with no remote binding).
- The editor's local UI issues a cryptographically random 32-byte token, encoded as 43 unpadded base64url characters, and displays the port and copyable token. The token binds one document session, grants and lifetime. Closing the document, revocation, timeout or shutdown invalidates it. Never log or echo tokens. Loopback alone is not authorization.
- Each JSON object is at most 1 MiB **before** the terminating NUL. Strict UTF-8; no duplicate object keys; no raw NUL inside the object; reject unknown fields, unsupported versions and commands. Reject ambiguous or noncanonical encodings; parsed strings are data. Literal NUL in textual source/presentation fields is not supported. Arbitrary binary data uses base64.
- Initial recommended limits: 1 MiB frame, 128 insertion items per transaction, 64 MiB per staged asset, 128 MiB total staged per session, 10-minute idle asset expiration, rate/connection/queue limits. Servers advertise actual limits, which may be lower. Resource checks precede allocation/decode.
- One request ID per operation; unique within the token session. Replay of the *same authenticated request ID and canonical payload* receives the stored response, not a second insertion. Reuse with different payload fails (`ID_CONFLICT`). Serialize mutations per document and use an expiring bounded acknowledgment ledger. If a session or ledger is lost, the client must inspect or ask before retrying; never blindly repeat an insertion.

### Request envelope

```json
{"v":1,"id":"hello-1","token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","op":"hello"}
```

The token in all examples is a placeholder, not a credential. Fields `v`, `id`, `token`, `op` are mandatory. Insertion and inspection requests additionally carry an opaque `doc` obtained through `hello`. Only the bound document is accepted. Each insertion and Save includes `baseRevision`, an opaque revision that changes on any relevant source or rich-layer edit, external source change, undo or redo. Point handles and inspection cursors are revision-bound.

### Replies

Success:

```json
{"v":1,"id":"insert-note","op":"insert","ok":true,"result":{"doc":"d_kdtree_01","revision":"r_105","applied":1,"sourceBytesAdded":0,"richItemsAdded":1,"insertedIds":["ai-invariant"],"saveRequested":false,"sourceChanged":false}}
```

Failure:

```json
{"v":1,"id":"stale-1","op":"insert","ok":false,"error":{"code":"STALE_REVISION","message":"The document changed; inspect current positions before retrying.","currentRevision":"r_108","retryable":false}}
```

An **insert acknowledgment** means the editor transaction completed; no explicit disk save was requested. A separate successful Save acknowledgment confirms the persisted revision. `sourceBytesAdded` is exact newly inserted source bytes after explicitly requested EOL conversion; `richItemsAdded` counts top-level rich payloads plus attached enrichments, not decoration ranges. A successful annotation-only transaction reports zero source bytes, and source text must be exactly unchanged. `insertedIds` lists stable IDs created in editor content, not live objects, paths or executable code.

---

## 3. The small command vocabulary

| Operation | Effect |
|---|---|
| `hello` | Authenticate and describe bound document, revision, grants, supported payload / position kinds and limits. No document modification. |
| `inspect` | Optional, scoped read-only source or anchor page, only with a separate local read grant. |
| **`insert`** | The sole content-editing command. Inserts one or more independent items as one editor transaction. No remote replace or delete. |
| **`save`** | Invoke normal Ctrl+S only for the bound current named document and its normal companion(s), after revision and grant checks. No Save As or path argument. |
| `asset.begin`, `asset.chunk`, `asset.seal` | Optional bounded staging of inert bytes for an insertion; no document mutation or host file paths. Small assets can be inline instead. |

### Grants

A session token is not an all-powerful credential. The local user chooses which operations to grant:

- `rich.insert`: source-neutral insertions.
- `source.insert`: direct literal source insertions (planned; not granted by the current proposal-only implementation). Separate opt-in, because code may become compiler-visible (and regular autosave may persist it).
- `source.propose`: separate source-proposal-only permission, which stages one bounded literal source batch for explicit local human review; it never applies or persists.
- `source.read`, `anchors.read`: separately opt-in read-only positioning assistance.
- `asset.stage`: optional staging of bytes, bounded and scoped to this editor.
- `document.save`: optional grant to persist this current named document by its existing normal Save behavior. Explicitly separate from insertion; the UI makes the grant clear.

A source payload with attached enrichments needs both insertion grants. Unavailable methods or content kinds are rejected even if the token is otherwise valid. Default newly opened session should have only `rich.insert`, with a convenient separate Save checkbox; no raw file reads, code execution, or implicit grants. The local UI may narrow a grant to this document and permitted region/size. No remote operation changes grants.

### `hello` result

```json
{
  "v":1, "id":"hello-1", "op":"hello", "ok":true,
  "result":{
    "doc":"d_kdtree_01","revision":"r_104","name":"kdtree.js",
    "grants":["rich.insert","anchors.read","document.save"],
    "payloadKinds":["note","styled-text","rich-html","svg","media","link"],
    "positionKinds":["source","source-byte","editor-edge","element","point","rich-text","index"],
    "indexSpaces":["source","editor"],
    "limits":{"frameBytes":1048576,"assetBytes":67108864,"sessionAssetBytes":134217728}
  }
}
```

The display name is not a file-system authority. Index spaces are explicitly advertised. Capabilities are backend- and grant-specific: Tcl/Tk may not initially support every rich HTML/SVG presentation. Unsupported kinds must fail explicitly, never silently become source code. A user may choose an inert attachment instead.

### Optional `inspect`

```json
{"v":1,"id":"inspect-1","token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","op":"inspect","doc":"d_kdtree_01","view":"anchors","limit":50}
```

`view:"anchors"` returns bounded descriptors with revision-bound point handles for editor element boundaries, actual text nodes, and user caret/selection endpoints. For a text node it can also return `textNode` and its scalar `length`; the caller may address any legal scalar boundary explicitly. Existing unique author-supplied IDs are literal IDs, not selectors. The UI may expose handles only for grant-permitted regions. The optional preview is data, limited and omitted when not authorized.

`view:"source"` returns only the bound document's exact current plain source page, with `startLine`, `startColumn`, `startByte`, `encoding:"utf-8"`, `indexUnit:"unicode-scalar"`, `revision` and optional opaque `nextCursor`. Pages are capped and don't split CRLF or Unicode scalar boundaries. Do not trim this source, omit tabs, normalize Unicode, or return the lossy renderer projection. A client can compute byte/line positions; revision prevents stale positioning. This is not a general-purpose file reader or arbitrary HTML query.

`view:"editor-index"` optionally returns the bound editor's precisely defined rich index text, with `startLine`, `startColumn`, `text`, `revision`, `indexUnit:"unicode-scalar"` and optional `nextCursor`. Because these contents can include source as well as rich text, require both source.read and anchors.read. This inspection view is available only when the backend advertises the editor index space and can map every returned legal boundary to its actual current editor position. It is not raw DOM access or a lossy source export.

---

## 4. One precise insertion primitive

```json
{
  "v":1, "id":"insert-note", "token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "op":"insert", "doc":"d_kdtree_01", "baseRevision":"r_104",
  "items":[{
    "target":{"kind":"source","line":12,"column":4,"affinity":"after-rich"},
    "payload":{"kind":"note","text":"The invariant: points stay on their designated side of the split.","id":"ai-invariant"}
  }]
}
```

### Positions: enough expressive power to insert anywhere in the document

| Target | Example | Meaning |
|---|---|---|
| Compact Spectral index | `{"kind":"index","index":"2.3","space":"source","affinity":"after-rich"}` | Familiar line.offset syntax; `2.end` means line 2 end, `end` is the selected coordinate space's end. |
| File source line/column | `{"kind":"source","line":12,"column":4,"affinity":"after-rich"}` | Exact plain source: one-based line, zero-based Unicode scalar column, before the scalar at that column. EOL is not a column. |
| UTF-8 byte offset | `{"kind":"source-byte","offset":128,"affinity":"before-rich"}` | Exact source byte boundary, excluding any encoding BOM. Reject split UTF-8 scalar or CRLF; unsupported encodings fail. |
| Full editor edge | `{"kind":"editor-edge","at":"end"}` | True editor start/end, including trailing diagrams and multimedia; distinct from source end. |
| Stable rich ID | `{"kind":"element","id":"kd-partition","at":"after"}` | Before/after the editor member, or `inside-start`/`inside-end` of an editable container. Unique exact literal ID, not CSS or XPath. |
| Editor point | `{"kind":"point","handle":"p_caret_104"}` | Revision-bound handle captured by local UI or inspection (caret, selection start/end, annotation boundary). No remote cursor navigation or replacement. |
| Within rich text | `{"kind":"rich-text","node":"node_kd_label_104","offset":5}` | Any legal scalar boundary of an editor text-node handle issued for this revision. Not a path into toolbars, media internals or noneditable controls. |

### Familiar index notation

The compact target is first-class, not just documentation shorthand. Its grammar is strictly **positive line number, dot, nonnegative offset or end; or the exact word end**. For example:

```json
{"v":1,"id":"insert-index","token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","op":"insert","doc":"d_kdtree_01","baseRevision":"r_112","items":[
 {"target":{"kind":"index","index":"2.3","space":"source","affinity":"after-rich"},"payload":{"kind":"note","text":"An indexed insertion.","id":"idx-note"}},
 {"target":{"kind":"index","index":"2.end","space":"editor","affinity":"before-rich"},"payload":{"kind":"styled-text","text":" explanation","id":"idx-end-line"}},
 {"target":{"kind":"index","index":"end","space":"editor","affinity":"after-rich"},"payload":{"kind":"styled-text","text":"End of walkthrough","id":"idx-end"}}
]}
```

- `1.0` is the first boundary on the first line. `2.3` is line 2, scalar offset 3 (offset 0 is before the first character). `2.end` is immediately before the line's terminator, or after its last character if it has none. `end` is the actual end of the chosen space, not an imaginary extra Tcl text-widget newline. No automatic insertion of a final newline.
- **Source space** uses exact compiler-visible document text: tabs, invisible characters, blank lines and EOLs are not discarded. `end` means exact source EOF; how zero-source-width enrichments at that boundary are ordered is given by affinity.
- **Editor space** addresses the rich editor sequence itself, counting supported editable textual content (including rich explanatory text) and logical editor line breaks. Noneditable graphics, media controls and note buttons contribute zero width; affinity selects their side. `end` with after-rich is the true end including trailing rich objects, matching the established editor append behavior. It is not automatically the old source-only projection or older getIndexedText behavior where the two differ. Backend adapters must specify and verify their mapping, and offer editor-index inspection before advertising this index space. If a position cannot be mapped unambiguously, fail rather than guess. This is how the familiar notation remains usable even where Tcl/Tk and HTML native index implementations differ.
- Existing Tcl/Tk index expressions such as arithmetic modifiers, screen coordinates, substitutions, arbitrary widget marks or `end-1c` are **not evaluated**. A parser accepts only the grammar above, validates bounds, then calls a fixed internal insertion routine. Caret/selection-based insertion uses revision-bound point handles instead.

The structured line/column and UTF-8 byte-offset alternatives remain useful for programmatic clients. All forms resolve to editor positions in the bound revision, not interpreter expressions.

Unicode scalar values are used consistently across JavaScript and Tcl, rather than JS UTF-16 units or backend-dependent index semantics. Convert internally and test astral characters, combining marks, tabs and CRLF. Offsets are insertion boundaries, not selection-replacement ranges. The same source location can occur next to several zero-width-in-source annotations; `affinity` explicitly selects before or after that rich material. For arbitrary internal rich placement use an exact editor text-node/point handle, not an arbitrary DOM selector.

A source payload can use an editor-element or point target **only if** that boundary maps uniquely to an authoritative source position. Any target outside editor content, stale, invalid, ambiguous, unsupported or inside a noneditable object fails with no mutation. This is the difference between *any document position* and *arbitrary interpreter control*.

### Payloads

There are only two conceptual kinds: **literal source** and **source-neutral rich content**. All forms are data, including programming-language text.

| `kind` | Fields | Semantics |
|---|---|---|
| `source` | `text`, `eol`, optional `decorations`, `enrichments` | Deliberate literal source addition. Can carry typed styling and rich material anchored relative to the newly inserted text. |
| `note` | `text`, optional `label`, `id` | Native note/button, inert UTF-8 explanation. |
| `styled-text` | `text`, optional `style`, `id` | Formatted *explanatory* text, never compiler source. |
| `rich-html` | `html`, optional `id` | Safe rich HTML fragment, source-neutral; no script or executable attributes. |
| `svg` | `svg`, `alt`, optional `id` | Validated static diagram, source-neutral. |
| `media` | `presentation` = image/audio/video/attachment, `asset`, `alt`, optional display `filename`, `id` | Inert embedded asset, inline base64 or staged handle. |
| `link` | `label`, `target` (HTTPS or editor ID), optional `id` | Data link, no automatic navigation or external resource load. User decides whether to open. |

New IDs are unique stable editor IDs; supplied author IDs use a safe identifier syntax. Validate all IDs and internal references, reject collisions rather than guessing. The server may allocate an ID and return it when none is specified. Existing target IDs may be arbitrary bounded literal strings; locate by equality within editor, never interpolate into selector code.

**Important:** `rich-html`, `styled-text`, notes, links, SVG and media must use an explicit *source-neutral representation* understood by each backend's projection and persistence. `contenteditable=false` or appearance alone is not sufficient. The adapter must prove that compiler-visible source is byte-identical before and after a rich-only transaction. Legacy inserted HTML that contributes ordinary text cannot be assumed neutral. No new rich form is advertised before this invariant and persistence/reopen tests pass. If web/Tk cannot safely represent a type or target, reject it.

**Current experimental styled-text adapter subset:** the separate local
Explanation Session grants notes, restricted static SVG and styled-text;
Explanation + Save also grants clean-source current-name Save. Input is
1–24 LF-separated lines of at most 72 scalars per line, Unicode letters,
marks, numbers, punctuation/symbols and ASCII space; no controls, format
characters, non-ASCII spaces or entirely blank text. Only the schema's
four boolean styling flags and two #RRGGBB colors are consumed; minimum
foreground/background contrast is 4.5:1. The host compiles literal content
to an inert, bounded SVG using existing source-neutral SVG projection,
with exact line text and accessible description; no raw markup, CSS,
style expressions or external references. It is verified by exact
host/VM serialization, projection, independent XML/HTML and normal
companion persistence/reopen tests; native GUI and complex font shaping
remain pending. This narrower adapter limit does not change the wire
schema or imply support by other backends.


#### Example: a complete illustrated section appended or inserted after an existing diagram

```json
{
  "v":1,"id":"insert-diagrams","token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "op":"insert","doc":"d_kdtree_01","baseRevision":"r_105",
  "items":[
    {
      "target":{"kind":"element","id":"kd-partition","at":"after"},
      "payload":{"kind":"svg","svg":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 24\"><path d=\"M 0 12 H 100\" stroke=\"#222222\"/><circle cx=\"50\" cy=\"12\" r=\"4\" fill=\"#00aaff\"/></svg>","alt":"A partition line and pivot","id":"ai-pivot"}
    },
    {
      "target":{"kind":"editor-edge","at":"end"},
      "payload":{"kind":"rich-html","html":"<section><h3>Review checklist</h3><ul><li>Check the split invariant.</li><li>Check the base case.</li></ul></section>","id":"ai-review"}
    }
  ]
}
```

Both payloads are source-neutral. No received HTML executes, loads external resources or contributes compiler-visible text.

#### Example: insert literal code already decorated and explained

```json
{
  "v":1,"id":"insert-code","token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  "op":"insert","doc":"d_kdtree_01","baseRevision":"r_106",
  "items":[{
    "target":{"kind":"source","line":17,"column":0,"affinity":"after-rich"},
    "payload":{
      "kind":"source","text":"const pivot = 5;\n","eol":"document",
      "decorations":[{"from":0,"to":5,"style":{"bold":true,"foreground":"#4455AA"}}],
      "enrichments":[{"at":16,"content":{"kind":"note","text":"An illustrative pivot value.","id":"pivot-note"}}]
    }
  }]
}
```

`text` is inserted literally, not interpreted as HTML, JavaScript or Tcl, even if it contains those languages. `eol:"document"` explicitly converts only the **new text's** line separators to the current EOL convention; `"verbatim"` requires literal representation and rejects if the backend cannot preserve it. No existing text is normalized. Source insertion is separately authorized and precisely verified against the expected exact splice. `decorations` use half-open logical scalar ranges `[from,to)` within new text; `enrichments.at` is a scalar boundary within it. Logical CRLF counts as one newline for these relative positions. Styles are typed bold/italic/underline/monospace flags and six-digit foreground/background colors. Decorations cannot rewrite source characters. If adding styled code and media in one transaction, use these relative anchors; no nested remote operation or executable template is needed.

---

## 5. Save the current file, exactly as Ctrl+S

The only persistence operation is the current-document **Save**. It is a distinct message after one or more insertion acknowledgments:

```json
{"v":1,"id":"save-1","token":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","op":"save","doc":"d_kdtree_01","baseRevision":"r_110"}
```

No filename, path, overwrite option, contents, format, selected target or Save As parameter is accepted. The server must already hold a named, user-authorized editor document with a normal existing save target. Invoke the ordinary editor save workflow for that document, writing the existing source file and its established Spectral companion(s) exactly as the editor would on Ctrl+S. A standalone editor without an already authorized save handle, or an unnamed/untitled file requiring Save As or a permission prompt, returns SAVE_REQUIRES_USER; it does not open a remote chooser or invent a name. On experimental Tcl/Tk, the separate fixed Save adapter uses the normal HLT serializer and guarded established companion path, requires already-current exact named source and a verified supported passive HLT layout (notes, preexisting passive F/M and exact default-geometry native PNG), and never writes the source file itself. It verifies exact ordered rich positions, referenced identities/embedded payloads, native PNG and geometry, and full protected editor state before commit and after readback, including exact supported visible tag ranges/style and priority-independent overlaps. For untagged and v1 reference images the native and mapped PNG transport bytes must still match exactly. Existing explicit v2 semantic image tags use a separate exact decoded RGBA sample identity: both the captured native photo and exact mapped reference revision must independently match the tag; equivalent filter/compression/RGB-to-opaque-RGBA representations may differ. V1 transport digests retain their original meaning; v2 is not a new wire protocol version, a remote retag operation or a native image insertion grant. Unsupported layouts require ordinary local review/Save. Remote native Tk insertion in the notes + Save session remains note-only, no arbitrary attachment insertion or paths. A separately locally authorized passive-reference-only native session grants link insertion only and explicitly excludes Save, notes, media, source edits and navigation. No event pump or remote chooser. On VS Code, use the same confirmed-source/explicit-rich-layer save path, not arbitrary fs.writeFile.

**Implemented subset (VS Code, 28 Dec 10:30):** separately granted current-name Save for already-confirmed clean named local source (exact UTF-8 disk bytes, optionally BOM) and normal rich companion only. Dirty source, dirty open companion tab or unreviewed stale reconciliation preview require human review/Save. No source write is attempted; source receipt is already-current. See SIP_RUNTIME.md in the active VS Code extension for guarded persistence and limitations. Other backends and dirty-source normal save remain pending.

Require the document.save grant and the exact expected baseRevision, serialize with other document operations, recheck immediately before Save. Treat a concurrent change, cancelled save or unconfirmed write as unsuccessful; normal editor save participants/autosave remain under the local user's settings, never caller-controlled. If a save participant or concurrent edit changes the requested revision and prevents proof of its exact persisted state, report failure/current revision rather than claiming success for the requested one. Do not overwrite newer source or stale companion content; preserve recoverable drafts as the normal save behavior permits. Save does not itself authorize insertion or change filename.

Confirmed success:

```json
{"v":1,"id":"save-1","op":"save","ok":true,"result":{"doc":"d_kdtree_01","revision":"r_110","savedRevision":"r_110","name":"kdtree.js","source":"saved","rich":"saved","status":"saved"}}
```

Both applicable layers must be independently confirmed at the requested revision (a no-op is `already-current`, overall `already-saved` if no writes were required; a layer not present/applicable is `not-applicable`). A Save acknowledgment does not imply a new content revision if the content is unchanged. The name is display information, never a path. A repeated identical Save request ID returns its recorded result; it does not re-save a newer revision.

A source and companion write are not necessarily one filesystem transaction. If source persistence is confirmed but the rich companion cannot be confirmed, return a failure with the independently known states rather than false success:

```json
{"v":1,"id":"save-partial","op":"save","ok":false,"error":{"code":"SAVE_PARTIAL","message":"Source persistence confirmed, but the rich companion could not be confirmed.","currentRevision":"r_111","retryable":false,"saveState":{"source":"confirmed","rich":"unconfirmed","recoveryAvailable":true}}}
```

For unconfirmed source save with no companion write, use SAVE_UNCONFIRMED, source unconfirmed and rich not-attempted. State values are confirmed, not-attempted, unconfirmed or not-applicable; recoveryAvailable is true only if a recovery was actually preserved. Record these outcomes idempotently. Never report success based only on an asynchronous save invocation or a dirty flag. A caller cannot bypass the revision and path checks by reusing the request. Human review is required if state is uncertain or a retry would persist a different revision.

---

## 6. Large multimedia without arbitrary host file access

A client can read its own file and send validated bytes, never a **path for the server to read**. For small assets:

```json
{"kind":"media","presentation":"image","asset":{"kind":"inline","mime":"image/png","base64":"<actual base64>","sha256":"<actual 64 hex digits>"},"alt":"A diagram"}
```

The placeholders above are illustrative, not valid wire values. Actual examples with matching bytes and hashes are in the machine-readable examples file.

For large media, stage data independently of the document:

1. `asset.begin` with bound `doc`, declared `mime`, exact decoded byte length and SHA-256; returns an opaque handle, `nextOffset:0`, expiration.
2. `asset.chunk` with that handle, sequential decoded byte `offset`, canonical base64. Maximum decoded chunk 384 KiB; bounded cumulative bytes. Return actual next offset. Retry only with idempotent request ID; reject gaps, overlap, excess or out-of-order chunks.
3. `asset.seal` checks declared decoded length, SHA and content type, returns a sealed handle. A staged handle has no path and grants no file read/write capability. Validation precedes use. It expires, is cleaned on close/revoke, and is usable only by its originating token/document session.
4. Use `{"kind":"staged","handle":"asset_q12"}` in a media payload inside `insert`. Only then may the backend materialize the data in its safe portable rich representation. No executable temporary file, no automatic open, no arbitrary filesystem destination.

Data URI decoding and media limits are enforced on actual decoded bytes, not just caller claims. Validate supported media by content, not extension. A generic file attachment is inert bytes with a sanitized display filename, never run or auto-opened; the user explicitly chooses to retrieve/open it. The examples file includes a complete worked three-frame staging exchange for a small UTF-8 attachment, with correct hash.

---

## 7. Validation and transaction semantics

For each authenticated request (the insertion-specific steps apply to insert; Save follows its separately bounded sequence in §5):

1. Frame and parse strictly as JSON; reject duplicate keys, unknown fields, malformed UTF-8, noncanonical base64, over-limit data and invalid types. Dispatch through a **static fixed switch** or whitelist, never by evaluating strings or using an unrestricted property/procedure lookup.
2. Validate token, document scope, lifetime/grants, requested payload kinds and resource budgets. Refuse privileged or unsupported capabilities before parsing heavyweight content.
3. Resolve all target positions against exactly `baseRevision`, including existing IDs, scalar ranges, source boundary mappings and editable regions. Recheck at application. A changed revision rejects the transaction. All targets refer to pre-transaction state; inserted text's relative enrichments are internal to that item. Items at the same insertion boundary are applied in request array order, including rich affinity; backend must support this deterministically or reject.
4. Prepare sanitized inert rich content and all asset references, decoded-byte checks, the exact expected authoritative source splice, and the proposed rich-layer changes **before any mutation**. Source payloads affect only stated source spans, no normalization of untouched bytes. Rich-only payloads must not change source at all.
5. Apply as one editor transaction / undo group, with no implicit disk save. Verify resulting source equality to the expected source bytes and rich-layer integrity; on error roll back and verify pre-transaction state. A backend that cannot guarantee this for a mixture of content kinds or positions must refuse the transaction. If exceptional engine failure makes state uncertain, return `STATE_UNCERTAIN`, disable further writes and instruct inspection/recovery; never claim a successful insertion or recommend automatic retry. Do not promise filesystem-level atomicity.
6. Advance revision once for successful mutation, record completed acknowledgment for idempotency; respond with exact insertion summary. Do not leak stack traces, host paths or token.

### Inert rich markup is an essential security boundary

No received JS, Tcl, scripts, `eval`, `Function`, `uplevel`, `subst` of user data, HTML executed as application code, arbitrary procedure names or CSS selectors. HTML is parsed in an inert context, not attached until accepted by a typed allowlist sanitizer. Use literal text APIs for source/text/note. For rich HTML permit supported presentation structures (e.g. paragraphs, headings, lists, tables, bold/italic, safe inline style) and recognized nonexecuting media/links; reject scripts, executable event attributes, frames, forms, objects, arbitrary CSS imports/URL loads, dangerous URI schemes, remote resource references and malformed/unsafe SVG. SVG allows a deliberately limited static vector subset; block script, foreignObject, external references, executable events, and unsafe CSS/animation. No untrusted content creates arbitrary application controls. HTTPS hyperlinks are inert until expressly clicked by the human. Internal IDs resolve only inside the current editor document.

Do not simply strip unsafe markup and pretend the requested annotation was inserted unchanged: reject or return a clear explicit unsupported-content error. Validate sanitized representations and **reopen/export** paths too, because an HTML file may later be opened outside the VS Code webview. A CSP is useful defense in depth, not the security boundary. Tcl/Tk parser and widgets must use list/data arguments, never perform substitution on those strings. A Tcl JSON parser must retain types and detect duplicate keys before conversion to a dictionary; a parser that silently conflates strings with numbers or overwrites duplicate keys is insufficient for the wire validator. All editor adapters honor the source-neutral marker/representation and exact byte check.

### Errors

| Code | Meaning |
|---|---|
| BAD_JSON, BAD_VERSION, BAD_REQUEST | Invalid framing/JSON/version/request shape |
| UNAUTHORIZED, FORBIDDEN, UNKNOWN_DOC, SESSION_EXPIRED | Token, local grants, document scope or session invalid |
| STALE_REVISION, BAD_TARGET, UNMAPPABLE_TARGET | Stale or ambiguous location, mapping not possible |
| UNSUPPORTED_CONTENT, UNSAFE_CONTENT, BAD_ASSET | Unsupported/unsafe content, decoding or hash/type error |
| ID_CONFLICT, LIMIT, BUSY | Different payload with repeated ID, resource/queue limits |
| SOURCE_CONFLICT | Source changed or exact source-preservation verification failed |
| SAVE_REQUIRES_USER, SAVE_UNCONFIRMED, SAVE_PARTIAL | Current named-file Save requires user action, could not be confirmed, or only one persistence layer was confirmed |
| STATE_UNCERTAIN, INTERNAL | Unexpected failure; do not assume successful insertion or blindly retry |

Optional `currentRevision` and zero-based `itemIndex` identify the failure. `retryable` indicates only whether a safe reattempt may be considered after the indicated condition changes; for an unknown delivery outcome, retry the identical ID while session ledger still exists, never a new ID blindly.

---

## 8. Compatibility and implementation plan

The current Node/Tcl clients already use NUL-delimited UTF-8 TCP, so their **transport** can largely survive. Change command-file content from a script to JSON; read files in the client and encode payloads. The Node and dedicated Tcl structured CLIs are implemented; the latter deliberately limits its supported requests to the tested live VS Code subset. Preferred dedicated entry points and explicit Node alias:

```text
node sip_client.cjs <port> --json insert-note.json
node cmd_client.js <port> --json insert-note.json
tclsh sip_client.tcl <port> --json insert-note.json
```

The accompanying self-contained **Spectral-AI-Command-Client-Guide.md** is intended to be handed directly to an AI operator: it documents the implemented Node and Tcl CLIs, protected token injection, copyable request templates, exact targets, success/error checking, media staging, Save and retry discipline. Ship it with both clients and verify their real CLI syntax against it. Current experimental VS Code server grants native note insertion at proven source indexes and editor edges; separate Diagram sessions also grant validated restricted static SVG; Explanation sessions additionally grant source-neutral bounded styled-text (SVG-backed literal cards). Separate Image Explanation sessions add media only for bounded inline static 8-bit RGB/RGBA non-interlaced PNG (no staged assets, file paths, URLs, other presentations); verify exact original digest, canonicalize the bounded PNG transport container without ancillary metadata, then independently verify a closed typed native image and source-neutral receipt. See the client guide for current limits. Separate local Save commands grant current-name Save for already-confirmed clean source only. Full protocol capabilities and native GUI validation remain pending. Inject the session token securely in the client, not in committed command examples. Old `insertHtmlString` becomes a `rich-html` payload after explicitly classifying source vs rich content. `insertTextFromFile` becomes literal source or styled-text data; the client reads the local file. `insert_image`, `insert_note_button` and media routines receive validated typed arguments within the editor. Arbitrary `setHtmlElement`, `removeHtmlElement`, Save As and arbitrary evaluator functions are **not** in v1. The old `save()` workflow maps to the new current-name Save request (with a local grant and verified revision). Existing AI workflows needing replacements require separate deliberate user-controlled features later, not a hidden escape hatch. Keep prototype evaluator isolated during the transition, disabled by default for production; never auto-fallback to interpreting malformed JSON as code.

Implementation should proceed beyond this document in tested slices: shared request/response fixtures and strict validators in Node/Tcl, opt-in document-scoped service/session, typed insertion/Save dispatcher, native text/note insertion, exact source byte and persistence oracles, sanitized HTML/SVG and media staging, clients and real webview/Tk integration. A successful request shape alone is not a security proof.

### Essential conformance matrix

- Same valid protocol requests and exact idempotent response on both backends; version errors and unknown commands/fields denied.
- Reject malformed UTF-8/JSON, duplicate keys, deeply nested/oversize frames, unauthenticated/expired/wrong-document tokens, unsupported payloads, excessive assets, corrupt chunks/hash, stale/invalid handles, arbitrary selectors, JS/Tcl snippets masquerading as command objects.
- Reject executable HTML/SVG, JS URI, external resource URLs, dangerous styles/attrs, path traversal or object key injection. Confirm no remote call can execute, read a host file or open another document. Validate persisted/reopened companion in addition to current UI.
- Test exact source and rendered rich projection with notes, diagrams, attachments and literal code; verify CRLF/LF, whitespace, Unicode scalar boundaries including supplementary characters, no final newline, repeated anchors and zero-width annotations.
- Current-name Save rejects missing grants, stale/unnamed/unbound documents and all path/filename/Save As fields. Verify exact successful and partial persistence, no duplicate re-save, and no false success on cancelled save.
- Strict index parsing and source/editor space boundaries: 2.3, 2.end, end, zero-width rich objects, supplementary Unicode and line-ending boundaries, reject arbitrary index expressions.
- Concurrent edits reject stale revisions; batch failures are atomic (or honest state-uncertain error with recovery), one undo group, no automatic retry duplicates; backend-native and client interoperability tests on disposable loopback instances only.

**Artifact status:** This is a protocol design, not a production implementation. `spectral-insert-v1.schema.json` is a Draft 2020-12 schema for wire shapes; `spectral-insert-v1.examples.json` contains complete sample request/reply pairs, including staged bytes and stale/unsafe failures. The validation script checks example shape conformance and invalid shapes. Authentication, revision binding, sanitization, semantic restrictions, exact source invariants and transaction guarantees must be implemented and independently exercised; a JSON schema cannot enforce them by itself.


## Source proposal staging (additive SIP/1 revision 3)

`source.propose` is an explicit distinct request and grant. It does not reuse
the successful `insert` receipt (which would falsely indicate mutation).
The current VS Code proposal-only session is locally started and bound to one
clean named source/rich view, no other command listener, Auto Save off. The
Node client uses the same strict UTF-8 NUL frame, token, ID and doc/revision
checks. Items are source-only closed targets (source/index source space/
source-byte plus affinity) and payload kind source, text and EOL only, no
decorations, enrichments, path, arbitrary commands or other content. Maximum
16 items and 4096 verified added UTF-8 bytes. Receipt status is
`pending-local-review`, revision unchanged, `applied:false`,
`sourceChanged:false`, `saveRequested:false`. It includes bounded expiry,
proposal ID, exact item canonical SHA-256, candidate source digest, verified
proposed bytes and actual mapping mode. No source text or private local file
identity is disclosed. One immutable proposal; exact accepted ID replay
returns the original receipt until stale/expired; no replacement by another
request. A stale live revision or pending expiration revokes it. Local take
revokes token/listener then separately verifies captured native/source/companion
and rich snapshot identity, exact items and candidate, presents full local
mode/confirmation and may apply an undoable native/rich unsaved transaction.
No remote direct source edit, source read, Save, path, delete/replace or script
execution. Cancel/stale/partial uncertainty remain fail-safe. Tcl client can submit and independently validate proposal receipts to a
proposal-enabled VS Code listener, using the fixed local digest helper before
send. Tcl/Tk editor backend and existing rich-only sessions reject the op. Native GUI validation pending.
