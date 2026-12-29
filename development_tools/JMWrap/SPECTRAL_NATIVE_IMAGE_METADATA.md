# Native Spectral image metadata and safe local preservation

This describes the native Tcl/Tk HLT rich layer. It is distinct from
the SIP/1 wire protocol. A compiler sees only native source text, not
these metadata tags or image cells. Current remote Tcl/Tk insertion
remains note-only: the local PNG transaction, image hooks and proofs
are not a remotely granted operation.

## Existing HLT representation

A semantic image metadata tag has no formatting options or bindings,
and describes exactly one complete existing native image atom. It uses
ordinary HLT P/E definition and S, I/EI, /S span records; no new HLT
token is introduced. Old untagged images retain their existing behavior.

- V1: `spectral_media_v1.<id64>.<alt64>.<canonicalSha256>`
- V2: `spectral_media_v2.<id64>.<alt64>.rgba256.<pixelSha256>`

`id64` and `alt64` are exact Unicode UTF-8, unpadded URL-safe Base64
using the canonical encoding. ID is 1–128 ASCII characters matching
`[A-Za-z][A-Za-z0-9_.:-]{0,127}`. Alt is a literal Unicode string (empty
allowed, at most 1024 scalar values / 4096 UTF-8 bytes); no control
characters, NBSP or angle brackets. The canonical digest is 64 lowercase
hexadecimal characters. Unknown versions, noncanonical fields, duplicate
logical IDs, clipped or multi-atom ranges, style or executable binding on
a metadata tag, and content mismatch must be diagnosed rather than guessed.

The old V1 digest is the existing bounded canonical PNG **transport**
encoding hash. Its algorithm validates PNG container/chunks, CRC and
inflation bounds, strips ancillary chunks and recompresses the preserved
filtered scanlines. It is not a decoded pixel equivalence test. V1
behavior is not silently redefined. An unchanged decoded image may get
a different V1 transport hash after a native re-encoder.

V2's decoded sample identity is SHA-256 over:

1. ASCII domain `spectral-png-rgba-v2` followed by one NUL byte.
2. Width and height, each unsigned 32-bit big-endian.
3. Exact row-major RGBA8 sample bytes, top row first.

Only bounded static non-interlaced 8-bit RGB/RGBA PNG is supported by
the fixed proof; each RGB pixel is expanded to opaque RGBA. All five
PNG scanline filters are reversed independently. Compression level,
filter strategy and split IDAT do not change the decoded identity.
All RGBA values, including RGB behind fully transparent pixels, remain
significant; color-managed appearance equivalence is not claimed.
Physical Tk decoder loss of such samples must explicitly refuse, not
silently replace identity. Existing wire PNG transport validation
and hashes remain unchanged.

Neither raw tag text nor arbitrary HTML/Tcl is a command. Tags are
parsed as literal data. An older native consumer unaware of V2 should
refuse its reserved tag rather than interpret the digest as V1. Use
the explicit versioned proof for V2; no automatic migration from V1.

## Review, restore, HTML and Save

The HTML exporter and HLT comparison inspect actual complete spans,
verify real bounded referenced or embedded PNG bytes, expose decoded
literal alt and stable ID, and show exact version-matching identity.
HLT diff keeps ordinary source/material projection unchanged while
the rich review identifies label edits. Captured reference bytes and
file identity are rechecked before guarded side/merge commits; an
output cannot alias a reviewed referenced image. Stale or inconsistent
metadata falls back to raw evidence or refuses output. Exact original
streams remain reviewable.

Strict V2 named/current local restore preflights source tokens and
semantic image input before widget mutation, then independently verifies
actual native full-photo decoded samples. Original embedded transport
bytes are retained. Unsupported strict partial/tag-only/case/overview
transforms refuse. Existing V1 tags keep transport semantics.

The separately granted experimental current-name native companion Save
may validate already-existing supported V2-tagged images by matching
decoded samples of actual native photo and exact mapped reference
revision, with old full protected state/geometry/anchors/source/tag
proof still in force. Ordinary untagged/V1 reference images retain
their exact native PNG byte requirement. No caller-supplied file path,
Save As, source rewrite or new insertion capability is introduced.

## Local candidate transaction and recovery

The staged local PNG path is generated with a trusted nonce and ordinal,
never requested as an arbitrary local file. Typed whole-batch preflight
precedes exclusive binary creation. Full ordinary protected evidence is
captured before owned image exclusion; only the proved new image, complete
metadata span and exact map entry normalize out. Old source bytes,
rich order, attachment bytes, styles, marks, mappings, generation and
evidence budget remain protected. Placement uses source scalar indexes
translated to Tcl protected units and original rich affinity; not a
raw native command expression. Same-boundary images are placed in reverse
native index order to retain original request order.

The actual Tk overview uses both `image_filenames(fullPhotoName)` and
`image_shrunk(attachmentPath)`. The local proof validates the fixed
3x nearest-sample thumbnail and exact old overview cache/global names.
Local generated full photo and thumbnail must be unique, independently
verified, and checked before any owned cell removal. Exact proof after
each partial step permits clean reverse rollback; uncertain states keep
stage files/draft, not speculative removal. Committed stage files are
never silently deleted by an undo. Explicit local dirty marking and undo
must retain this proof discipline; neither is a wire operation here.

## Evidence and remaining physical gate

Headless models test exact source including CRLF and supplementary
scalars, original rich state, V1/V2 independent representations,
strict parser/export/review/Save, exclusive staged binary bytes,
overview grid/old cache, local placement/owned rollback and deliberate
fault recovery. The actual physical Tk Photo decoder/re-encoder,
actual native image instance name/index, downsample implementation,
Windows filesystem identity and complete physical undo/rollback need
separate real-display tests. Cloud missing display is a prerequisite
block, not a native pass or failure. Do not broaden native image
capabilities until those proofs and explicit local authorization are
complete.

In a disposable extracted release containing the optional physical
fixture, run from its root:

    tclsh development_tools/JMWrap/test_tk_native_v2_image_transaction.tcl

or the full optional Tk suite:

    node check-spectral.cjs --optional-only --tk

The physical fixture never starts a listener and does not operate on
your live checkout. Follow WINDOWS_SMOKE.md for the current test
expectations; if a physical regression fails, preserve its exact
diagnostic and keep native image grants disabled.
