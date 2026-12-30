# SIP/1 runtime implementation status

29 December 2026: the constrained Node runtime is wired to the active
VS Code rich editor through a fixed native note/static SVG/styled-explanation/inline PNG/PCM WAV adapter and explicit
local session UI. Actual host entrypoints, extracted webview
transactions and real loopback TCP are tested together using a
disposable file and VM DOM model. Native VS Code/browser execution
remains pending; this is an experimental subset, not yet a production
security certification. The existing prototype VS Code/Tcl evaluator
channels still exist, are unsafe as production interfaces, and must
never be used as a fallback. In one extension host the legacy and SIP
listeners cannot run concurrently.
The shared [protocol](../../spectral-protocol/Spectral-Insertion-Protocol-v1.md)
and [AI command-client guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md)
remain the full target contract. The dedicated Node and Tcl CLIs are implemented and tested against the current VS Code subset; The native Tcl/Tk editor now has a default-disabled experimental note-only opt-in controller, with real loopback/headless application proof; native Tk and full editor capabilities are pending.

| Capability | Status |
|---|---|
| Strict byte frame, UTF-8, decoded duplicate keys, scalar strings, depth/node and size limits | Implemented and tested |
| Closed SIP/1 schema, mirrored into standalone extension package | Implemented; 44 published example directions verified |
| Local random token, document/panel binding, rich-only note grant | Implemented, explicit local modal |
| Fresh live state, revision, serialized operation, bounded replay and rate/expiry | Implemented and headless-host tested |
| Real loopback TCP, bounded queue/frame/clients, socket timeout | Implemented; actual TCP checks |
| Native note insertion at true editor start/end; optional ID; fixed N label | Host + extracted webview tested, exact source unchanged, one undo entry and explicit rich Save; native GUI pending |
| Familiar source index and exact source/byte coordinates | Source-space index and source line/scalar implemented and advertised in experimental host/VM adapter; exact byte offset remains offline only, pending encoding proof. See [source anchor proof](SIP_SOURCE_ANCHORS.md). |
| Static SVG (restricted) | Separately disclosed local Diagram Session; typed namespace DOM, exact projection and source proof, real CLI/host harness; native GUI pending |
| Bounded styled literal explanations | Separate local Explanation Session or Explanation + Save, compiled to inert static SVG; exact literal and source projection, host/VM and both CLIs; native GUI pending |
| Bounded inline PCM WAV | Separate Audio Explanation Session, canonical PCM16 only with fixed native controls and no autoplay, host/VM and both CLIs; native GUI pending |
| Bounded inline static PNG | Separate Image Explanation Session, typed PNG only, exact original SHA and canonical pixels/closed DOM, host/VM and both CLIs; native GUI pending |
| Bounded staged PNG/WAV | Separate Staged Media Explanation Session, in-memory chunks with digest, strict validation, quota and expiry; both clients/host VM verified |
| Source payloads, other rich content, inspect | Not dispatched; fail closed |
| Current-name Save on confirmed clean source | Separate explicit local grant; exact source/companion readback, replay, no-op and partial results tested; dirty source / unresolved preview require human Save |
| Node structured CLI (file/stdin, loopback, protected token, matched receipts, no retry) | Implemented and real TCP/actual host-harness tested |
| Tcl structured CLI and independent strict typed parser | Implemented, actual TCP and selected host/VM tests; native Windows unverified |
| Authenticated Tcl session and bounded loopback | Real Node/Tcl client, protected candidate and experimental local controller verified headlessly; native display pending |
| Tcl/Tk editor integration, legacy default migration | Experimental note-only menu behind explicit process environment opt-in and modal; production/native verification pending; legacy mutually excluded |

## Local operator session (experimental, rich insertion with optional Save)

Open a named local source in the Spectral Web rich editor. From the
VS Code Command Palette choose **Spectral Web: Start SIP Note Session**.
Read the modal and choose Start and copy token. Only native note inserts
at proven source-space positions or true editor edges of this specific editor are granted; no read
of source, source edits or remote Save in this default command. To explicitly grant persistence, select **Spectral Web: Start SIP Note + Save Session** instead. This permits saving only the current normal rich companion after the named local source is already confirmed on disk; dirty source and unresolved reconciliation preview require human action. The session binds an assigned
loopback port (shown in the information message) and copies the
cryptographically random token to the local clipboard. Treat it as a
credential; do not pass it through chat, command-line arguments,
notes, logs or files. The UI does not echo it. Use **Spectral Web:
Stop SIP Note Session** while that editor is active to revoke it.
Closing/replacing its panel, changing plain source externally,
expiry or an unverified transaction also revokes the session. The
listener is stopped on close or explicit stop, and the expiry timer
checks every five seconds. If a legacy listener is running, stop it
first. For static SVG choose **Spectral Web: Start SIP Diagram Session** (no Save)
or **Spectral Web: Start SIP Diagram + Save Session** (clean-source Save).
For styled literal text choose **Spectral Web: Start SIP Explanation Session**
or **Spectral Web: Start SIP Explanation + Save Session**. The first grants
notes, SVG and styled-text; the second adds only clean-source Save. **Spectral Web: Start SIP Image Explanation Session** (or **Start SIP Image Explanation + Save Session**) is an additional explicitly disclosed local grant for bounded inline static PNG images only. Old sessions do not gain the new capability. The browser sees a validated local re-encoded PNG, not raw client markup or a URL. **Start SIP Audio Explanation Session** and **Start SIP Audio Explanation + Save Session** additionally grant strict inline PCM WAV; Image remains PNG-only. **Start SIP Staged Media Explanation Session** and **Start SIP Staged Media Explanation + Save Session** separately enable temporary bounded chunk staging of those two formats only.
See [static SVG safety and live insertion](SIP_STATIC_SVG.md) and
[styled explanations](SIP_STYLED_TEXT.md). No server starts on load. Use the new dedicated Node client
(sip_client.cjs) and the linked AI guide; never send JSON with old
-c/-f modes or executable text to the structured listener.

## Three explicit layers

- `sipProtocol.js`: bounded byte parser and closed schema validator.
  It uses JSON.parse only on individual checked string literals, so
  decoded duplicate keys cannot be silently discarded. Null-prototype
  parse objects, strict UTF-8, reject escaped NUL/lone surrogate, reject
  noncanonical or non-exact numbers. Validation of shape is not content
  safety or permission. The canonical schema is stored in
  `development_tools/spectral-protocol/`; its byte-exact shipped
  runtime copy and independent example fixture are checked in the
  normal extension tests. Unknown internal schema vocabulary fails.
- `sipSession.js`: await createNoteSession(adapter, localOptions) generates a
  random 32-byte base64url token and opaque doc handle. Token is returned
  solely to the trusted local caller for explicit local clipboard handoff,
  never echoed in a wire reply. Explicit operations: hello and native
  note inserts, static SVG only with separately disclosed diagram session; Save only with separate local allowSave grant and fixed adapter. All other valid commands rejected. Authenticated exact
  request ID + canonical payload replay returns the stored reply; no
  eviction and duplicate insert on ledger exhaustion. Default 10-minute
  idle expiry, one-hour absolute lifetime, max 512 request IDs, 64
  attempts per second including invalid requests. A local caller can
  narrow limits. Secret is compared with timingSafeEqual; no security
  claim against hostile local OS account or compromised editor.
- `sipLoopback.js`: startSipLoopback(session,{port}) starts only upon
  trusted local call, bind explicitly 127.0.0.1, default port 0 (OS
  assigns local port), no network command starts/stops server. TCP
  byte frames decoded only after NUL. Oversize/overqueue connections
  close, no eval or lax text fallback. Eight concurrent clients default,
  at most eight queued frames and two MiB queued payload per connection,
  bounded one-MiB frame and one reply; wait for write, idle timeout.
  stop() revokes session and closes listener/sockets.

## Local adapter's mandatory contract

The runtime uses a small trusted local adapter contract:

- getState({signal}) (sync or async; awaited fresh before and after a transaction) returning stable opaque documentIdentity,
  current opaque revision, basename name and SHA-256 sourceHash of the
  authoritative current exact compiler-visible source. Revision changes
  on every relevant source/rich edit, external change or undo/redo.
- async insertNotes({expectedRevision,items,signal}) resolving only explicitly
  supported position kinds. Validate all targets and unique IDs in the
  actual current bound editor, preflight atomically, then apply one
  source-neutral native-note transaction and undo entry with no source
  writes, no eval and no implicit save. Note text is literal data,
  encoded via existing note machinery, never evaluated as HTML or JS.
  Return {revision,insertedIds} only after verified commit. If nothing
  changed and a target or source invariant prevents insert, return
  {rejected:"BAD_TARGET"|"UNMAPPABLE_TARGET"|"SOURCE_CONFLICT"|
  "UNSUPPORTED_CONTENT"}. Runtime confirms before/after document
  identity, revision and sourceHash. A thrown or unverifiable result
  revokes the session with STATE_UNCERTAIN; no retry advice or
  purported rollback. The adapter must itself implement atomicity,
  undo, safe live rendering, source preservation and persistence
  before the product can claim them. Both methods must honor the
  local AbortSignal and implement a bounded host/webview reply timeout;
  revocation aborts the session, a noncooperative adapter is not safe.

Default runtime position kind is editor-edge; the active VS Code adapter
also advertises index (source space only) and source. Source index requires exact
authoritative-source mapping (no guessing or invoking Tcl index
expressions). Editor index space is not advertised until its required
inspection view is implemented. The headless fixture's note text with
script and Tcl/JS-looking syntax remains inert. It is not a proof of
actual DOM or Tk behavior. The new lifecycle (document close/rebind, explicit stop, external source
change and expiry) is wired. The Node client is tested against the
actual TCP runtime and host/VM-webview path. Native GUI validation remains next. Rate and resource controls are bounded
but not a complete local denial-of-service defense.

Run `node test/run-tests.js` for the runtime unit and actual loopback
tests, or `node check-spectral.cjs` from the snapshot root. Test
listeners are ephemeral and shut down. Do not expose them remotely.
Optional independent validation: python test/audit-sip-schema.py
compares 5,056 mutated request/response shapes against Python
Draft 2020-12 (190 accept, 4,866 reject), with exact agreement.


## Live adapter and transaction proof

- lib/sipEditorAdapter.js sends only two dedicated bridge messages
  sipSnapshot and sipInsertNotes, with panel-local correlation UUID
  and five-second timeout. Current source version/hash and actual
  cleaned webview HTML/source projection/monotone DOM epoch form a
  revision. MutationObserver records are flushed synchronously, so
  changing and undoing to identical markup does not resurrect old
  revisions. Local snapshot is limited to 16 MiB; larger or unverified
  projections are rejected rather than silently normalized.
- The live webview compares the expected entire snapshot synchronously,
  reserves all supplied IDs including existing DOM IDs, allocates
  anonymous IDs with browser crypto, prebuilds native buttons with
  base64-encoded literal note text and native click/textarea handling.
  Only fixed N label is supported (other labels fail closed). One
  synchronous batch retains existing DOM nodes; trusted typed host paths
  map to filtered live child lists and coalesced text clusters. Descending
  Range/child insertion groups with stable ordering at equal raw offset,
  one undo entry. Ambiguous or unrepresented coordinates fail closed. No ordinary changed or save message is sent by SIP.
- The host independently reconstructs exact expected note button markup
  from typed input and returned IDs, and requires exact equality
  around all original HTML. For indexed transactions the host also reparses
  and proves raw projection unchanged. Source version, exact text/hash and
  projected source must match before/after; no WorkspaceEdit or save
  is used. It sets only the acknowledged rich snapshot for existing
  save/recovery paths. Ordinary stale snapshots with an earlier epoch
  cannot overwrite it. Explicit rich Ctrl+S persists the acknowledged
  companion while retaining exact source bytes.
- If a successfully delivered result becomes uncertain (external
  edit/source change, closing or canceling during the request), a
  correlated late receipt within the bounded 30s recovery window is
  preserved separately when available; no canonical or source write.
  Recovery after a lost webview/panel message is not guaranteed:
  keep the editor open and inspect it after STATE_UNCERTAIN. No
  automatic resend. This is not full hostile-local-process protection;
  prototype evaluator and user/plugin scripts remain separately
  trusted local development tools.

## Implemented Node client

Use node sip_client.cjs PORT --json request.json (or --json - for
stdin), optional --timeout-ms N (100–60000, default 30000). The
explicit cmd_client.js --json alias invokes the same dedicated client
and malformed structured requests never fall back to legacy mode.
The token must come from the local SPECTRAL_SESSION_TOKEN environment,
not the template or argv; strict canonical 32-byte base64url credential.
Strict bounded JSON before/after injection, actual byte frame limit,
127.0.0.1 IPv4 only, single connection/request, absolute deadline;
no automatic retry. Strict reply parser/schema/ID/op and consistency
checks (document, counts, revision, source-neutrality, supplied IDs,
Save/asset receipt where applicable). Credential-echo or malformed/
uncorrelated reply refused without dumping it. Exit 0 matching success
JSON, 2 matching error JSON (may still be uncertain), 3 local or
connection setup failure before send, 4 uncertain after attempted
send or output failure. Intentional null-ID error is not a correlated
reply. Consult shared AI guide for actual note-only operator setup,
copyable templates and future capability distinctions. This transport
does not cryptographically authenticate arbitrary local services;
use the exact port supplied by the trusted editor.

Next: additional source-neutral typed rich payload adapters and Tcl/Tk
parity. The [static SVG safety and live insertion](SIP_STATIC_SVG.md)
layer is now tested headlessly; native GUI parity remains pending. Dirty-source Save remains restricted pending native host
save-participant/conflict-dialogue validation. Native GUI verification of the [exact
source anchor integration](SIP_SOURCE_ANCHORS.md) remains pending.
Update AI guide against each tested implementation. Legacy default
migration must follow verified structured functionality; no fallback
and no remote exposure.

## Guarded current-name Save (clean-source subset)

The separate Start SIP Note + Save Session command and modal grant
document.save in hello. The ordinary note session never grants it.
No request path, content, filename, Save As, generic command, read or
source insert. Match document and exact live base revision, same
per-panel queue. The adapter rechecks fresh cleaned webview snapshot
before accepting the rich draft locally, at pre-publication check,
and after publication. No general source change/saveAll dispatch.
The same explicit rich-layer save function, companion name, metadata
builder and saved-draft state are used. The guard refuses dirty source,
dirty open companion editor, or initial stale/malformed reconciliation
preview before a separate human rich Save. Does not invoke document.save
or WorkspaceEdit in this subset; the authoritative source must already
exist and match exact UTF-8 bytes, with or without BOM. Other encodings,
unnamed/aliased/nonregular/missing source require human action.
Source bytes, EOL and BOM are unchanged.

The companion path is derived solely from local document URI. Record
SHA-256 of exact observed initial companion (or confirmed absence) and
refresh after an acknowledged explicit save; refuse on mismatch.
Read regular single-link files with bounded file size, lstat/fstat
identity/mtime/ctime verification and O_NOFOLLOW where supported.
No overwriting symlink/hardlink aliases. Before publication write a
complete bounded exclusive temporary in the same directory, sync it,
preserve existing mode bits, recheck exact source and companion
identity/content plus fresh revision and grant. New companion is
published by exclusive hard link then remove temporary name; existing
companion by same-directory rename, no unsafe fallback. Recheck live
revision after publication, then exact disk readback of both layers.
If already-current companion metadata and editor fragment exactly
match the requested snapshot, preserve bytes and timestamp (no write).
Ordinary manual save still uses existing workspace provider.

This is not a multi-file transaction, not a filesystem-level CAS,
and not a complete hostile-local-process defense. Noncooperative
external file writes in the narrow check/rename gap cannot be excluded
portably. File mode bits carried for existing file; filesystem ACLs,
special metadata and Windows native host remain unverified. On
unsupported exclusive-link/rename or readback failure report partial or
uncertain, never unsafe retry. New source is never written; recovery
uses only established separate rich snapshot path and reports true
only if recovery actually created. A matching successful reply has
source already-current, rich saved or already-current, exact
savedRevision and status; no new content revision. Partial and
unconfirmed replies include only known persistence states, are
idempotently recorded; STATE_UNCERTAIN revokes. No arbitrary path or
remote chooser. The dirty-source ordinary save participant path
remains deliberately unimplemented pending exact proof.

Tests cover real listener/CLI/actual provider and extracted VM webview:
separately granted Save, refusal dirty source/companion and unreviewed
preview, exact BOM/CRLF disk source and exact companion, no-op and
replay, external companion conflict and preserved recovery. Independent
filesystem guard tests exercise new/existing path, aliases,
cancellation, source/companion external races and post-publication
readback mismatch. Actual native VS Code desktop not available in cloud.

## Advisory source-context evidence on inserted notes
The VS Code host assigns native note IDs, and stamps each authorized SIP note with an inert source-text/identity/payload declaration using the same freshly checked local document snapshot as the insertion receipt. The external SIP/1 schema and client commands do not change; a client cannot supply this field. A later source edit or note edit does not refresh it. Visual Diff, Merge Review and complete annotation audits can expose drift in the original declaration as separate advisory evidence. See [ANNOTATION_REVIEW_AUDIT.md](ANNOTATION_REVIEW_AUDIT.md) for the format and limits. This is not a signature, author identity, semantic review or new remote capability; neither Tk nor other media types are stamped by this implementation.

For exact source-indexed native notes, the local VS Code host may additionally capture an inert bounded raw neighbourhood at the planned unique source boundary. The optional `data-spectral-note-anchor-context` attribute binds its raw previous/current/next lines and relative exact UTF-16 offset to the existing whole-text declaration. The remote client cannot supply or refresh it; the existing SIP/1 command schema and indices are unchanged. Editor-edge, hidden/ambiguous and oversized cases have no local claim. Both review surfaces retain whole-source drift even if the local neighbourhood matches, and explicitly flag leading UTF-8 BOM ambiguity when actual document text and physical file encoding cannot be equated. See [ANNOTATION_REVIEW_AUDIT.md](ANNOTATION_REVIEW_AUDIT.md) for the format and evidence limits.

New native authorized SIP static SVG and styled literal explanations now receive one additional inert host-generated root `data-spectral-media-context` declaration binding the authenticated exact document text, canonical SVG payload bytes, ID and representation kind. This is **not** a change to the externally supplied SIP/1 payload fields or the accepted SVG grammar. Typed validation and exact DOM receipt remain mandatory; the browser receives only the existing closed typed tree plus the host-only declaration, and the attribute is attached after native canonical SVG creation verifies. Review can report independent whole-source and canonical media payload drift/ambiguity without reinterpreting arbitrary SVG. The capture is advisory, not evidence of author identity or semantic correctness, and is not refreshed by editing. An optional separate bounded indexed local-neighbourhood declaration may accompany newly captured media; the whole-source evidence is never muted or refreshed. Editor-edge or ambiguous/oversized placement has no local claim. See [ANNOTATION_REVIEW_AUDIT.md](ANNOTATION_REVIEW_AUDIT.md).

For a newly inserted static SVG or styled explanation at a uniquely mapped exact source index, the host can also attach `data-spectral-media-anchor-context` to the same verified typed root, after the whole-media declaration. This independently binds the bounded raw previous/current/next-line neighbourhood and relative UTF-16 boundary to the existing whole-media declaration and original offset, under its own media-specific hash domain. Exact receipt and source-neutral verification include both attributes. The client sends the familiar source index as before, never either metadata attribute. See the local media capture section of [ANNOTATION_REVIEW_AUDIT.md](ANNOTATION_REVIEW_AUDIT.md).


## Bounded typed inline PNG image insertion (29 Dec)

The existing closed SIP/1 media schema is unchanged. The new local Image Explanation command adds media to advertised payloadKinds, with assetBytes=393216, sessionAssetBytes=0, no asset.stage. The session and adapter both restrict media to presentation image, asset kind inline, MIME image/png, no filename. No staged/file path, URL, raw HTML, active SVG, audio/video, attachment, generic read, or broader source/save grant. The + Save variant is separately disclosed and retains current-name clean-source-only rules. The Node and Tcl clients carry this existing typed template; both validate source-neutral zero-byte receipt and exact item identities (including generated ID counts). The Tcl client rejects unsupported media shape before TCP.

lib/sipInlinePng.js verifies exact original SHA-256 and canonical standard padded base64 (original and canonical binary bytes <=393,216), strict existing bounded PNG chunk/CRC parser, exact decompressed scanline length and filter byte, 8-bit RGB/RGBA, no interlace/APNG/tRNS or unknown critical chunks. Dimensions <=2,048 per side and 1.5 million pixels/image; aggregate 3 million pixels/batch plus frame and 2 MiB mixed markup budgets. Re-encode static scanlines and discard all ancillary metadata (including color profiles), no original binary byte fidelity promised; decoded pixel samples retained. The caller supplies literal Unicode alt text <=1024 scalars, rejecting controls/NBSP/angle brackets for deterministic browser attribute serialization. Host constructs a closed descriptor with only kind 'png', ID, canonical base64, exact width/height and alt. media/sipInlinePng.js independently checks the exact canonical three chunks and CRC, dimensions, base64 and closed fields before creating a fresh fixed-attribute img with inline data:image/png. No original client bytes or arbitrary attrs reach the webview.

Mixed batch source index/edge placement, exact raw and normalized source projection, one undo entry, exact host receipt and separate recovery are the same source-neutral mechanism as notes/SVG/style. The image is represented as an ordinary inert img recognized by the existing semantic inventory and safe raster thumbnail; no PNG creation-time source context stamp yet, and no PNG context claim in the combined note/SVG inspector. On explicit separately granted Save, the normal rich companion is verified and actual source bytes remain unchanged; no automatic Save. Tested actual Node and Tcl CLI against the host/VM, including refusal/no mutation, typed mixed notes+diagrams+cards+images, stale/uncertain receipts, explicit Save and reopen on disposable files. Actual Windows/native graphical verification remains pending. See the updated AI command client guide for exact complete JSON including a valid PNG asset/hash.

The offline client-side helper sip_prepare_png.cjs accepts one explicitly
named local regular PNG, bounded read and repeated exact identity/hash
check, validates with the same strict host PNG implementation, and emits
only the canonical metadata-stripped inline asset object and its exact
SHA-256 to stdout. No credential, listener, network or writes. This is
the preferred way for an AI operator to prepare a user-authorized PNG.


The native Tk counterpart now has an **experimental** local-only opt-in
controller in spectral_sip_tk_local_control.tcl, reached via the actual
barebones app's default-hidden SIP (experimental) menu only when
SPECTRAL_EXPERIMENTAL_TK_SIP=1 is set before launch. No auto-listener or
default grant. Separate local modal/file-generation checks/loopback random
port/clipboard token, old eval listener exclusion, close/reopen/revoke,
and guarded latest local undo retained after transport stopped. Actual
headless application model + real socket tests pass. It offers native note
insertion only, not remote Save/source/media. Real Tk display and Windows
verification remain a prerequisite to production default availability.
See JMWrap/SIP_TK_ANCHORS.md and the AI guide for the safe disposable
testing workflow.


## Bounded native inline PCM WAV (29 Dec)

The separately disclosed Audio Explanation palette commands inherit only the existing note, diagram, styled literal and inline PNG grants, plus presentation audio/asset inline/MIME audio/wav (no filename). The + Save modal adds the same existing clean-source current-name Save only. Image and every earlier session refuse WAV. No new wire schema, staging, remote file, URL, arbitrary markup, source, dirty-source Save or Save As. Hello reports the existing media enum (operator must know which grant was chosen), assetBytes=393216 and sessionAssetBytes=0. Both dedicated clients carry exact typed JSON.

Host validates exact canonical standard padded base64 and SHA-256 before parsing byte-for-byte strict RIFF/WAVE PCM16 little-endian, only fmt (size 16, codec 1) then data, exact entire file length, no unknown/metadata/extension/compressed chunks or tail, one or two channels, 8–48 kHz, exact byte rate/block align and nonempty integral sample frames. Original and embedded PCM bytes identical, at most 393216 bytes/item, 30s/item, 60s/batch, subject to overall frame and 2 MiB markup caps; real byte-bound durations around 2–24s. The independently validating browser module checks the closed descriptor kind/id/base64/channels/sampleRate/frames/alt against the exact RIFF structure, no arbitrary attributes. Creates only native audio with fixed id, inline data:audio/wav src, literal accessible label, controls, preload metadata, contenteditable false; no autoplay, loop, path or URL. Mixed rich batch, exact raw and normalized source projection, one undo entry, exact host receipt and uncertain recovery. Semantic inventory sees atomic audio, no context stamp yet. Save/reopen verified with actual provider/disposable source bytes in headless model; optional browser metadata-decoding/undo fixture added, actual graphical verification pending. No expansion of experimental Tcl/Tk note-only server permission. See AI guide for complete JSON example.

The offline companion `node sip_prepare_wav.cjs LOCAL.wav` emits the exact inline audio asset object to stdout, without a listener/token/network or writes. The shared bounded local snapshot helper now serves both PNG and WAV preparers: regular file, no final symlink/UNC spelling including canonical resolved path, bounded read, exact size and identity before/after, repeated read+digest verification after validation, private error output. WAV preserves exact original validated PCM, no conversion; PNG continues canonical metadata removal. Tests use actual child processes, source byte/mtime checks, invalid shapes and a deterministic same-size race on a disposable file.


## Bounded session-only staged media (29 Dec)

New explicit Staged Media Explanation and separately disclosed + Save modal. Existing definitions asset.begin/chunk/seal and staged handle used without schema change. Only PNG and PCM WAV, no filename, other MIME/presentation, file or URL; staged PCM WAV up to 1048576 bytes with the same 30s/item and 60s/batch duration caps; staged PNG and all inline media remain 393216 bytes; total declared reservations 1572864 bytes, at most 8 handles, chunk <=393216 decoded bytes with canonical padded base64, sequential nextOffset exactly, nonempty. Fixed 300s TTL from begin, no refresh on use. Session store has opaque random handle per declaration, strictly per originating authenticated document session. Reserve full declared size before allocation; release on purge, expiry, bad complete digest/content seal, revoke and Stop. Owned buffers zeroed on removal; no disk. Partial seal refuses; completed seal requires exact bytes/SHA and same host typed validator, returns only metadata; resolve yields fresh private inline object validated again by the normal adapter, never a mutable buffer. No stage document mutations; fresh binding check before dispatch, existing idempotent ledger and per-session rate/expiry. Old matching receipts are historical replay, never extend expired handle; new requests refuse expired/unsealed/foreign handles. No staged grant on earlier sessions or experimental Tk UI.

Compact insertion with staged handles requires fresh baseRevision; whole batch resolves under 2MiB encoded-media cap before adapter, then existing exact markup/image pixel/audio duration/source/transaction/undo/recovery proof. Direct actual real Node and Tcl CLI tested staging a 392044-byte WAV and inserting it three times with distinct IDs (greater than 1 MiB expanded editor markup, one transaction, unchanged source) plus staged PNG, inline PNG and note, rejected oversized repeated handle batch, incorrect target type, stale revision, unsealed/foreign/expired handles, wrong doc/token, conflicting/replayed request IDs, no Save grant. Actual provider separately authorized stage + Save tested exact source/companion untouched during stage, rich save/reopen with embedded literal bytes and no handle in companion, clean-source current-name only. Both clients validate type/offset/handle receipt; operator checks seal MIME/count/SHA against previous declaration as documented. Native graphical verification remains pending.

The companion `node sip_stage_asset.cjs PORT --doc DOC_ID --asset-json FILE|-` is a convenience uploader only (protected token environment, fixed loopback, optional timeout). Validates actual local prepared PNG (canonical metadata-stripped) or PCM WAV asset with exact digest, strict bounded JSON input, file snapshot identity before/after, explicit expected doc and advertised grants/limits. Fixed hello, begin, sequential 128KiB decoded chunks, seal with independent exact handle/MIME/size/SHA and conservative remaining lifetime proof. Outputs private `{asset:{kind:"staged",handle},doc,mime,bytes,sha256,expiresInSeconds}` JSON, no payload or token. No insert, Save, source retrieval or automatic retry. Definite refusal vs uncertain transport distinguished; incomplete reservation expires. Real subprocess/loopback tests include wrong doc/grant, malformed asset, fake receipt and disconnect without retry; actual provider stage, explicit insert and Save/reopen tested. Native GUI pending.


### Larger individual staged PCM WAV
The Staged grant alone advertises a 1048576-byte maximum for WAV; no other grant or inline schema cap changes. Authenticated sealed larger audio resolution creates an unforgeable-in-JSON local Symbol marker, kept by the adapter for exact preview/receipt and late local recovery; browser sees a distinct closed staged-wav descriptor, independent grammar/header validation and fixed native audio controls with unchanged markup (no persisted marker or handle). Inline wav descriptors still enforce 393216 bytes. No source mutation, mixed markup or duration budget widening. Explicit local client --wav-file LOCAL.wav reads and strictly validates named canonical PCM before any connection, rechecks snapshot, uses same bounded stage messages and exact seal proof; never sends path or auto inserts/Saves.

## Offline literal source insertion proof (not a wire capability)

The pure `lib/sipLiteralSourcePreview.js` is groundwork only. It previews a strictly source-only batch against a supplied exact source and editor fragment; requires exact raw source correspondence after EOL-only normalization, rejects lossy/hidden ambiguous legacy views, supports source-space line/scalar and byte targets with explicit rich affinity. Literal inserted text is fixed HTML text-node serialization (escaped &, <, >, NBSP; never interpreted as markup); explicit document EOL policy changes only inserted text, verbatim preserves exact input. Bounds source/item/batch/snapshot; rejects unsupported types, decorations/enrichments, invalid scalars/control characters, mixed content, blocked targets, CRLF split, conflicting structural projection, duplicate/ambiguous rich inventory. Every old annotation/opaque subtree and existing formatting own-tag semantic/byte identity retained in order. Exact separate source and HTML splices with source/HTML before/after SHA-256 of UTF-8 text and deterministic inverse removing only the inserted ranges; refuses if either live snapshot differs. No disk byte or native editor mutation claim, no remote grant. Source insertion remains forbidden in all actual SIP sessions until the provider can prove revision-bound source and DOM mutation, coordinated undo, cancellation and conflict recovery under actual editor behavior. Native autosave implications require explicit local consent.

### Separate offline legacy literal source preview

`previewLegacyLiteralSourceBatch` is an explicitly named local-only alternative to the exact-EOL-only default. The legacy editor raw bytes may be a lossy compatibility projection, never the authoritative source. Individual targets must have uniquely verified normalized source **and** raw editor origins; no guessed hidden whitespace, ambiguous edge or opaque nodes. Independently splice exact authoritative source, old raw editor projection with EOL-only literal text and old HTML with fixed escaped text; require parsed raw editor equals exact planned raw splice and normalized result agrees with exact new authority. Existing source/HTML retained outside insertions, all old annotation and opaque subtree hashes, formatting own-tag and semantic identities preserved, inverse of all three streams verified. Reports explicit mapping mode and raw-versus-authority equality separately, and separately hashed raw editor proof. Actual shipped kdtree layout can now produce a syntactically valid disposable comment insertion at a unique source location, retaining all 24 original notes, 21 SVGs and other atomic objects exactly; hidden document start/end and incompatible normalization still refuse. No source insert wire grant or native provider mutation.

### Local read-only preview command

`node spectral-source-insertion-preview.cjs --source FILE --companion FILE --items INSERTIONS.json [--legacy] [--document-eol lf|crlf|cr] [--candidate|--page]`. Strict JSON array of literal source items, explicit named distinct local source/companion/request snapshots, lossless UTF8, one encoding BOM preserved in exact candidate file bytes and physical file byte offsets distinguished from protocol offsets (exclude BOM). Default summary reports source/companion and candidate SHA-256, insertion coordinates/text and added bytes, original and proposed editor/raw hashes, mapping mode, raw/normalized proof and exact inverse. Explicit --candidate additionally includes sourceFileBase64 (exact proposed byte sequence) and editorFragment (inert serialized data, not full committed companion); bounded stdout JSON, no automatically created/overwritten files. --legacy enables only uniquely proven normalized origins; default remains exact-EOL-only. Rechecks all file identities and digests before return. Exit 0 verified preview, 1 refused, 2 invalid input. No listener, token, source mutation, filesystem writes or evaluation. Native source.insert remains forbidden.

### Typed raster/audio capture evidence (advisory)

Authorized typed native PNG, PCM WAV and larger staged WAV insertions now receive whole source and, at uniquely proved source indexes, local neighborhood evidence, using the existing versioned media-context grammar with separate PNG/WAV kinds. Strict inert fixed markup recognizer verifies the complete canonical PNG envelope and bounded decoded raster (no dependence on identical platform deflate encoding), or exact PCM WAV structure and byte limits, with literal exact label/ID and reserialization. Source/payload drift remains independent. Closed browser descriptor checks and exact host receipt include the fixed inert suffix; no command or new grant, no arbitrary URL or attributes, existing source bytes unchanged. Unmarked legacy images/audio remain unverified rather than retrospectively stamped. Safe raster thumbnails strip only validated exact context suffix; all other raster checks unchanged. Combined inspector scope expansion follows separately.

The current combined Spectral Web: Inspect Captured Explanations and --explanations CLI now use the distinct audit/view v2 format for complete note, SVG/styled, image and audio records, with explicit per-kind media counts, exact kind/ordinal guarded navigation and bounded flagged queues. Unmarked legacy media are unknown, not falsely captured. V1 combined reports remain verifiable/readable with original scope and digest; note-only v1 unchanged. No media data URI/bytes in report and no playback. Actual native host/VM navigation and new-only export verify exact originals, native GUI pending. Diff/merge SVG-specific scope remains unchanged until separate versioned work.

Visual Diff and Merge Review now include separate image/audio advisory queues for exact originals and verified selected output, plus additive allMediaContextSummary in complete comparison/merge audits, with existing SVG-only summaries and exact checklist format/binding preserved. Exact source navigation, typed payload drift and separate raw source context; no media playback or execution. Existing per-record media capture evidence is included in full digest, not proof of author or semantic validity.

### Unsafe VS Code prototype listener isolation

The old arbitrary-JavaScript `startCmdServer(port)` remains a **development
compatibility prototype**, not SIP/1 and not the production interface.
Starting it now requires a separate explicit native modal warning for an
active named local rich editor in a trusted workspace. The host does not
start a listener solely because a webview sends a request. Cancel/refuse,
panel replacement, trust change, simultaneous confirmation or existing SIP
session refuses the start. Only one legacy listener can exist; local
loopback only, ten-minute expiry, no command dispatch when the bound
editor is inactive/untrusted/replaced. The result must come from the
original bound webview. The prototype also closes/refuses excess queued
connections/commands. None of these guards makes arbitrary evaluation a
safe production API: any local process can send scripts while it is
explicitly enabled. Do not use it for ordinary AI augmentation. Prefer
the authenticated, allowlisted structured SIP/1 clients and grants.
Both legacy network evaluators refuse startup by default. The native
process must be explicitly developer-enabled with
SPECTRAL_ENABLE_UNSAFE_LEGACY=1 before any native warning is shown;
normal SIP clients or webview arguments cannot supply that consent.
The native default-No warning, active named trusted view/expiry and
local headless fixture flag remain mandatory as applicable. One listener,
ten-minute expiry, exclusive mode reservation, no automatic SIP fallback.
The VS Code host closes the old listener on panel replacement and closes
an unacknowledged listener or failed command delivery immediately.
Neither legacy evaluator is safe while deliberately enabled. See
[JMWrap/SIP_TCL_SESSION.md](../../JMWrap/SIP_TCL_SESSION.md).
Native graphical confirmation still requires Windows testing.

### Offline literal source proposal review (read-only)
Use `--page` instead of `--candidate` to emit a self-contained static HTML
review to stdout. Redirect only to a new private file; no input or
canonical companion is written. All insertions are against the original
source. Per insertion: line/scalar column, affinity, protocol and
physical source byte offsets (BOM distinguished), complete JSON-escaped
addition and bounded original before/after context. Raw and normalized
mapping modes are distinguished; hashes cover the selected original,
candidate, companion, items and editor streams. Exact source, rich
inventory and inverse proof reuse the same CLI planner. No active script,
media, link, form, apply or save control; source and explanations are not
rendered as executable HTML. No source candidate or companion body is
embedded. This is a captured saved-file preview, not monitoring or an
authorization to write. For a new review re-run on fresh inputs.

### Native read-only source proposal panel
From the Command Palette choose **Spectral Web: Review Literal Source
Insertion Proposal**. Select the three saved, distinct local files:
compiler-visible source, Spectral HTML companion and strict insertion
items JSON. Choose exact raw projection (recommended), or explicitly
allow only uniquely verified legacy normalized origins. Choose verbatim
items only, LF, CRLF or CR for document-EOL items. Cancel any picker to
stop without a write. The native panel reuses the same inert CLI page.
It refuses untrusted workspaces, symlink/alias/remote or duplicate inputs,
dirty selected buffers (including identity aliases) and currently open
rich editors/tabs on those files: save/review and close the rich editor
first, because its DOM may contain an unacknowledged draft. Inputs are
reverified before the page is published, and no page is shown after
a detected change. The panel represents captured saved bytes, not
live monitoring. Scripts, command URIs and local resource roots are
disabled, no message handler, apply, Save or mutation. Reopen to
recompute after any change. This is not a live source insertion grant.
Native graphical verification still pending; actual host adapter
tests use a mock VS Code picker/webview and real disposable files.

### Internal version-bound native literal source plan (read-only)
A new local internal module `lib/vscodeLiteralSourcePlan.js` prepares
literal insertion ranges from the exact proposal engine for an actual
clean, named, trusted, versioned native TextDocument. This is a planning
building block, not a contributed command, edit call, or SIP grant.
It verifies the saved UTF-8/BOM physical bytes and native text, refuses
mixed/CR-only or incompatible native document EOL, tests scalar-safe
UTF-16 offsets against native positionAt/offsetAt and independent
line/character calculation, and combines same-position inserts in
already proven rich-affinity/request order. Descending independent
source replay and exact inverse, candidate physical SHA and existing
rich inventory proof are retained. Version, exact text, file identity,
rich fragment and items hash are bound in a local recheck; a later
same-text version or same-byte replaced file refuses. No native buffer,
source file or companion is modified. Native source.insert is still
disabled pending actual version-bound edit, coordinated DOM
acknowledgement, undo/cancellation/recovery and explicit save/autosave
consent. Native TextDocument fixture added; cloud tests use an independent
coordinate model and real local files, not actual desktop execution.

### Explicit native readiness inspection (read-only)
Command Palette: **Spectral Web: Check Native Source Insertion Readiness**.
Same three explicit saved file pickers and exact/legacy/EOL choices as
the ordinary review. This separately loads the selected saved source
as a native TextDocument (without showing/editing/saving a source pane),
rechecks the same captured inputs, and adds a native readiness section
to the inert page. When compatible, the captured native document version,
EOL, coalesced zero-based line/UTF16 positions, physical file offsets and
insert byte counts agree with the exact proposal candidate hashes.
If native normalized text/EOL or chosen EOL would produce a different
candidate, it reports native readiness refused while the captured offline
proposal remains verified. Dirty/changed files, version, trust or
identity changes during publication suppress the page. No script,
command URI, local resource, action bridge, edit or Save. Ordinary
review and CLI output stay unchanged. Native GUI verification pending;
run in a disposable saved workspace. This is not a source.insert grant.

### Complete literal source + companion candidate (inert review only)
The local source insertion preview CLI adds a separate
`--complete-candidate` mode (mutually exclusive with `--candidate` and
`--page`). Exact same explicit saved source, complete HTML companion,
and insertion-items JSON; exact raw projection by default, explicit
`--legacy` for uniquely verified normalized origins only.
Full native companion envelope and declared plainText must match exact
supplied physical UTF-8 source (including any encoding BOM). Missing,
stale, duplicate or unsupported metadata/shell, duplicate editor IDs
or unverifiable inventory fail closed. No new generated shell fallback.
Only the certified editor fragment and metadata plainText JSON token
are replaced; every other original byte remains, including inherited
savedAt and source filename. The full candidate is inertly re-opened
and source/metadata, rich payload inventory, shell and exact inverse
verified. Context diagnostics flag potential explanation staleness
without treating unchanged rich payload as validation.
The completeCandidate object includes source/companion file base64,
SHA-256, byte counts, insertion JSON hash, original/candidate shell
and inventory digests, exact inverse and annotation context summaries.
This is JSON data only, not a saved companion; original active markup
is preserved, not sanitized. No files created or modified; redirect
only to a fresh private JSON file if desired, and never render candidate
HTML as trusted content. Existing fragment-only candidate and static
review modes are unchanged. Native source.insert is still disabled.

### Explicit new-only isolated literal proposal export
For a private disposable source+HTML pair (not an edit to the originals),
the local `spectral-source-insertion-export.cjs` can publish a verified
complete literal candidate in a new folder from the same three saved
inputs. First independently inspect the --complete-candidate proof or
static proposal; then run the export CLI WITHOUT approval:
```
node spectral-source-insertion-export.cjs --source SOURCE --companion SOURCE.html --items INSERTIONS.json --output-dir NEW_ISOLATED_DIR [--legacy] [--document-eol lf|crlf|cr]
```
Exit 1 is a read-only approval-required preview; no output folder/files
created. Copy only its approvalTemplate object into a new approval JSON
file, inspect all evidence and destination, set approved to true only
if you explicitly authorize this exact isolated pair, and rerun with the
same arguments plus --approve APPROVAL.json. Exit 0 exported, 2 refused.
The exact selected input identities/hashes, item hash, proof and modes,
candidate source/companion hashes/bytes, filename, new folder and its
physical parent identity bind approval. An input or output-parent
replacement, even same bytes, or changed approval/mode requires fresh
review. Approval file is also captured and checked through publication.
No Save As: the original companion sourceFileName must equal the source
basename. Output folder must be new, outside the input folders and Git
worktrees/administrative directories, no symlink/alias, never any existing
directory. A demonstrably empty reserved .git placeholder is not an
actual repository; nonempty directories, marker files/symlinks and
admin paths refuse. Original source/companion/items unchanged.
A descriptor-verified new-only publisher shared with semantic/historical
merge rechecks exact approved destination before creation, writes/readbacks
the source and companion, verifies exact source declaration and projection,
publishes distinct spectral-source-insertion-receipt.json last, and only
rolls back outputs whose physical identities/known bytes are still owned.
If replacement or verification is uncertain it retains the foreign or
incomplete files to inspect. Portable path guards do not eliminate every
adversarial same-user rename race. Receipt status complete means verified
isolated pair, not canonical Save. Preserve original active markup and
metadata including inherited sourceUri/savedAt; not sanitized, do not open
raw HTML as trusted executable content. Use a disposable trusted folder.
No live source.insert, remote change, canonical writes or Git operations.

### Native human-approved isolated literal source export
Command Palette: **Spectral Web: Export Isolated Literal Source Proposal**.
Select saved source, matching native HTML companion and insertion-items
JSON; choose exact/legacy and EOL modes. Close any open rich editor
for these files and resolve dirty native buffers first. Choose an
existing local output parent outside all input folders and repositories,
then enter a portable single NEW folder name. The command pins exact
saved bytes before destination selection, prepares the same candidate
as the local export CLI, and shows a separate native modal with original
input paths/hashes, exact destination and candidate hashes/counts,
bounded literal additions (clipping explicit) and preserved-rich
context risks. Review the complete read-only proposal first if needed;
cancel is safe. Only the exact affirmative **Export new isolated pair**
authorizes the host's captured new-only pair. Any stale selected identity,
changed input, dirty/open-rich state, trust or output parent change
refuses without publishing. The shared descriptor-verified publisher
creates the pair and source-insertion receipt last; no canonical/checkout
write, Save, live source mutation, auto-opening or executing original
active markup. On failure uncertain/foreign outputs are not deleted.
Native test adapter and real files verified; actual desktop still pending.

### Source insertion explanation impact (read-only)
The local preview CLI adds `--impact-page`, separate from --page,
--candidate and --complete-candidate. It requires the full exact
companion candidate proof (native metadata/shell and preserved ordered
inventory, no stale or unsupported envelope). The static page adds
annotation context risk beside exact literal insertion evidence:
all inventory/annotation counts, context-changed/mapping-uncertain/
shift-only/local-unchanged totals, shown and omitted counts per status,
capture-declaration note/SVG/raster/audio diagnostics before and after,
and risk-prioritized bounded rows with ordinal, kind, ID, unchanged
payload hash, original/proposed raw-source context, line/UTF16 boundary
ranges and explicit clipping/uncertainty. Whole-context evidence digest
covers all rows including omissions. Payload retained does not certify
explanation correctness or freshness. All text is escaped literal
data, including bidi/HTML controls; no raw media or active markup,
script, link, action, candidate base64 or write. Recompute on change.
From native Command Palette **Spectral Web: Review Source Insertion
Impact**, select the same trusted saved three files and exact/legacy/EOL
modes; the host shows the identical inert page, refuses dirty/open rich,
changed input or unverified complete envelope before displaying.
Ordinary proposal, readiness, complete candidate and isolated export
remain separate. Native desktop test still unavailable. Review context
risk before authorizing any isolated export.

### Complete local explanation impact audit and grouped static review
Use `--impact-audit` instead of every other output mode on the same
source/companion/items preview CLI. This read-only mode requires exact
complete candidate proof and returns the complete ordered annotation
context evidence as inert JSON (not a complete source/HTML/media
candidate). Source/companion before/after, exact items, ordered rich
inventory and context evidence SHA are bound to the audit; every
annotation ordinal and status counted, complete context digest
independently rechecked. Raw context previews may be clipped and
mapping unavailable; complete means every record, not full raw source
or annotation body. If complete bounded output exceeds the limit,
refuse rather than silently truncate. No writes, listener, edit/Save
authority, raw candidate HTML/base64 or media payload. Existing source
and full candidate modes unchanged. Use a fresh private output file
if redirecting stdout to inspect with a local AI.
The static --impact-page and native Impact review now group the
same bounded rows using accessible native details/summary: context
changed, uncertain mapping and capture inspection open first; lower
priority shift-only and local context collapsed, no scripts. All
displayed records remain in the page, explicit totals/shown/omitted
and evidence digest unchanged. Context drift or captured declaration
differences are inspection prompts, not truth judgments or evidence
that original rich payload changed.

#### Save the complete audit in VS Code
Run **Spectral Web: Save Source Insertion Impact Audit** in the Command
Palette. Select the same three saved local files, proof and EOL modes.
The native Save dialog shows the complete record count; choose a new
ordinary .json file in an existing canonical local directory. No existing
destination, alternate stream, alias or device-name file is overwritten.
This is the identical CLI --impact-audit result, including its trailing
newline; the host verifies the output and reports its SHA-256 and record
count. The input identities, exact bytes, workspace trust and dirty/open
rich state are rechecked after selection and through the write. It
will not publish a success if inputs changed or the output failed
verification. An uncertain new file may remain; inspect it or use a new
name. Cancellation does not create a file. This is a captured report, not
a live freshness guarantee, and neither edits nor saves any source or
companion. Share only with a trusted local AI since source context snippets
may contain private code. No automatic opening/sharing or webview/SIP
write action. Native desktop fixture awaits execution.


### Explicit local reviewed source adoption (not SIP)

`Spectral Web: Review and Insert Literal Source (Unsaved)` selects the active
named clean rich editor and local JSON, exact saved source/companion and live
DOM version and generation. The command requires trusted local workspace,
Auto Save off, no listener, clean canonical source and rich layer, complete
modal review (1–16 literal items, 4 KiB additions). No remote message can invoke
this authority. It separately proves old raw and projected rich anchor ranges,
ordered identities and declared local contexts across before/after-rich
insert positions. Exact raw renderer proof rejects hidden whitespace changes.
A detached browser preparation, private verified recoveries and repeated
file/input/version checks precede one coalesced undoable native insert. Rich
CAS and exact readback update the state only if the prepared identity proof
still holds. No implicit persistence; on partial or lost receipt, retain
recovery and conflict state, never auto-undo or retry. Normal local rich Ctrl+S
remains an explicit reviewed decision. All existing SIP grants still exclude
source insertion, dirty-source Save, arbitrary files, eval and editing paths.


### Explicit exact scope extension / unique legacy compatibility

The default local reviewed insertion remains exact raw and excludes named-line
/formatting interiors. Only the specific existing-scope or raw projection
refusal can offer a separate native mode selection; malformed source-only
items, invalid native positions/EOL or over-budget review are rejected first.
A known non-atomic own-tag source-line or formatting span may extend only on
its existing single logical line. Original markup and order, raw serialized
start/end, authoritative source ranges, normalized projection and declared
local context must all transport independently. Links, opaque/interactive
controls, unknown named structures and hidden/ambiguous raw boundaries are
not extended. Explicit unique legacy mode reuses exact independent raw
renderer splice of the old view and exact native source byte splice, with
normalized agreement; full browser-prepared serialized candidate must equal
the host candidate exactly. No guessed hidden whitespace; refuse any browser
repair. Both modes list affected IDs/scope ordinals in the complete native
modal, then reuse the same source/companion/JSON identity, recovery, clean
native version, Auto Save off, listener-free, detached probe and unsaved CAS
guards. No changes to the source-insert SIP permission or normal remote Save.


### Source-proposal-only authenticated staged session

The separate locally confirmed native **Start SIP Source Proposal Session**
issues a `source.propose`-only loopback token bound to the clean current
named source/rich document. Strict source-space literal JSON 1–16 items and
4 KiB verified UTF-8 additions. One pending immutable proposal, exact request
replay, ID conflict, TTL/idle/rate/size/credential and revision checks; no
remote direct editor mutation or Save/inspect/asset access. Actual read-only
preflight verifies source/companion physical identity and bytes, live native
version and rich generation/epoch, exact source/markup candidate and mode.
The wire receipt is pending-local-review; unchanged revision, `applied:false`,
`sourceChanged:false`, `saveRequested:false`. A local native command takes
the one-shot bound data and revokes/stops the listener BEFORE local review;
verifies exact current saved file identities (including same-byte replacement),
actual rich snapshot, canonical items, mapping/EOL and candidate source/HTML
digests. The same local mode picker and full source approval are required;
one undoable unsaved native edit and verified rich CAS, no implicit Save.
Stale/cancel/partial recoverable; no repeat after handoff. Node client verifies
new receipt digest and unchanged revision. Existing note grants and Tcl/Tk
server/client remain narrow; Tcl parser shares extended schema. GUI smoke
pending.


### Tcl client source proposal interoperability

The dedicated Tcl CLI can now submit the same closed `source.propose` request
to a VS Code source-proposal-only listener and validate the unchanged native
revision, exact item count/canonical-items SHA-256, possible native-EOL byte
delta, pending-local-review status and applied/sourceChanged/saveRequested
false. Exact canonical Unicode UTF-8 hash computed **before sending** using
the shared bounded `spectral_sip_digest.tcl` and fixed adjacent
`sip_hash_bytes.cjs` Node binary stdin helper; no user command/path/eval.
Missing helper refuses locally before socket (exit 3). Inconsistent receipt
refuses uncertain exit 4, never retries. Only source.propose loads this
helper; existing Tcl rich/Save client operations retain prior dependencies.
Existing Tk anchor `hashBytes` delegates to the shared audited helper. Actual
Tcl subprocess → Node source-proposal real TCP session, exact Node replay
and one-shot local handoff pass; eight forged receipt variants refuse. Tcl/Tk
backend still does not grant the operation; existing note backend
`FORBIDDEN` checked through both structured clients. Actual native source
proposal/loopback/unsaved adoption/Undo smoke authored separately; GUI pending.

### Passive reference links — separate local grant (experimental candidate)
An explicit local **Spectral Web: Insert Passive Reference** command inserts one source-neutral reference at a proved source index (or native editor-start/end). It does not start a listener or save. The separate **Start SIP Passive Reference Session** locally grants only link payloads and rich.insert; it cannot combine with notes/other media, staging or Save. The Node and Tcl structured clients both accept the existing link schema at source positions/edges, and verify exact rich IDs and source-neutral receipt; native Tk listener remains note-only. Labels bounded literal Unicode, exact unique editor ID or canonical HTTPS only. No href, arbitrary HTML/JS, remote navigation. External local click requires trusted human event, exact live canonical snapshot, generation and unique identity, trusted document, native default-No showing exact URL and a recheck before opening. Review/diff/merge lanes expose literal target evidence without navigation. Source and companion writes remain separate intentional local Ctrl+S. Actual local webview/host insertion+rollback, save/reopen/plain-source reconcile, Node/Tcl link-only TCP tests pass; physical native host still pending. See AI command client guide for full JSON template.
