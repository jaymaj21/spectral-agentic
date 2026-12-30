# Remote content API

> **Prototype, not a production security boundary.** This existing channel
> evaluates received JavaScript; the Tcl/Tk channel similarly evaluates Tcl.
> The proposed language-neutral insertion-only replacement is documented in
> [Spectral Insertion Protocol v1](../../spectral-protocol/Spectral-Insertion-Protocol-v1.md).
> The accompanying [AI command client guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md)
> documents the implemented Node SIP/1 client, indexed native notes,
> separately granted static SVG and current-name Save for confirmed clean source. Run
> `node sip_client.cjs PORT --json request.json` with a local session token
> securely provisioned in SPECTRAL_SESSION_TOKEN. See [SIP/1 runtime
> status](SIP_RUNTIME.md). Native GUI/Tcl structured support remain pending. Keep the prototype isolated and use
> only trusted local commands; never fall back to it from SIP/1.

## Legacy evaluator usage (trusted local development only)

The existing legacy loopback TCP server evaluates JavaScript in the active Spectral Web
editor. Both `cmd_client.js` -c/-f and the Tcl `cmd_client.tcl` legacy transport work; **send
JavaScript expressions only to the legacy listener**. The explicit Node
`cmd_client.js PORT --json file` alias is structured SIP/1, never legacy;
prefer the dedicated SIP client for new workflows.

The legacy network evaluator is disabled by default, even if a webview or
local command asks to start it. Only an isolated developer process explicitly
launched with SPECTRAL_ENABLE_UNSAFE_LEGACY=1 can show the native
unsafe-prototype warning. Developer-only opt-in plus native warning is
required; ordinary product use should use SIP/1. Do not enable this for AI
augmentation, and never use it as a fallback.
Only one temporary listener is allowed, on `127.0.0.1`, with a ten-minute expiry; it stops on editor closure/replacement or failed delivery. Prefer SIP/1.

## Insert and save

Create a UTF-8 command file, for example `populate.js`:

```js
await insertHtml("end", "report.html");
await insertTextFromFile("end", "notes.txt", 3);
return await save();
```

From this repository root (the directory containing both client scripts):

```powershell
node cmd_client.js 32123 -f populate.js
tclsh ./cmd_client.tcl 32123 -f populate.js
```

Run either client, not both, unless you intend to insert the content twice.
`-f` avoids shell quoting problems with HTML and JavaScript strings. For a simple
query, use `node cmd_client.js 32123 -c "getDocumentInfo()"`.

Commands can return a promise; the server awaits it before replying. An async
statement batch may use `return` for its final result, as above. Commands on one
connection run in order. Separate clients can still interleave work, so use one
batch/connection when order matters.

## Methods

| Call | Result and behavior |
|---|---|
| `insertHtml(index, filename)` | Reads a UTF-8 file and inserts its HTML. Returns `{index, insertedNodes, ids}`. |
| `insertHtmlString(index, html)` | Inserts an HTML string with the same behavior, without reading a file. |
| `insertTextFromFile(index, filename, highlight?)` | Inserts literal UTF-8 text and normalizes CRLF/CR to LF. Returns the insertion result plus `textCharacters`. |
| `getHtmlElement(nodeId)` | Returns the element's **outer HTML string**, suitable for the TCP reply. It does not return a live DOM object. |
| `listHtmlElements(selector = "[id]", limit = 200)` | Returns up to `limit` descriptors: `{id, tagName, textPreview, childCount}`. Limit range: 1–10000. |
| `setHtmlElement(nodeId, html)` | Replaces the element's **inner** content, retaining the element and its ID. Returns `{id, tagName, htmlCharacters}`. |
| `removeHtmlElement(nodeId)` | Removes an editor element and returns `{id, removed: true}`. The editor root cannot be removed. |
| `getHtml()` | Returns the complete portable editor inner HTML without opening a popup. |
| `getText()` | Returns the plain source projection used when saving. Source-neutral notes/media are omitted; the existing whitespace cleanup policy applies. |
| `getIndexedText()` | Returns the exact untrimmed text projection used for `line.character` addressing, including rich-control labels/SVG text where the existing indexer counts them. Use it to compute insertion indexes. |
| `getDocumentInfo()` | Returns source URI/name, companion filename, text/HTML character counts, element count and current caret index. |
| `save()` over TCP | Saves the source and its sibling `.html` layer. Replies only after successful writes, returning `{sourceUri, companionUri}`. |
| `saveDocument()` | Explicit name for the same disk save, available in both TCP and interactive JS Cmd. |
| `saveSnapshot()`, `undoSnapshot()`, `redoSnapshot()` | Manage the existing in-memory rich-content snapshot history. New content mutations snapshot automatically. |
| `commands("insert", {includeBuiltIns: false})` | Discovers available insertion commands, including these additions. |

The same content methods are exposed as `Spectral.insertHtml(...)`, etc.
`Spectral.save()` always means disk save. For compatibility, **interactive JS Cmd
`save()` still takes an undo snapshot**; use `saveDocument()` there for disk save.

### Indexes, files and highlighting

- Indexes use the existing `line.character` notation: lines start at 1 and
  character offsets at 0. `"1.0"`, `"2.end"` and `"end"` are examples.
  `"end"` appends after all content, including trailing images/SVG/media.
  Other indexes follow `getIndexedText()`, which can differ from the source-only
  `getText()` projection. Stable element IDs are usually easier for rich pages.
- Relative filenames resolve beside the currently edited source document, not
  beside the command file or client's working directory. Absolute paths and file
  URIs use the existing host file reader. Use forward slashes in Windows JS paths
  or escape backslashes.
- For `insertTextFromFile`, omit the third argument for unstyled text. A number
  or numeric string from 1 to 7 selects that highlighter's current color. A CSS
  color such as `"#e0f0ff"` or `"rgb(224,240,255)"`, or an RGB byte array such as
  `[224,240,255]`, applies a background highlight. Text is never parsed as HTML.
- HTML may be a fragment or a complete document. For a complete Spectral
  document, only `#editor` content is inserted; otherwise its body is inserted.
  Common presentation rules are inlined. As with Insert Files, application
  scripts, executable attributes and document chrome are not imported. Use
  data-URL media for portable self-contained content; relative media paths are
  not automatically resolved or embedded.
- File reads finish before mutation. Invalid indexes/colors and failed reads
  return an error without inserting partial content. An index is resolved again
  when the insertion executes, after reading the file.

## Stable element IDs

Give AI-managed sections unique IDs in the inserted HTML:

```html
<section id="ai-summary"><h2>Summary</h2><p>Initial content.</p></section>
```

Later commands can inspect or update just that section:

```js
getHtmlElement("ai-summary")
setHtmlElement("ai-summary", "<h2>Summary</h2><p>Updated content.</p>")
save()
```

Use separate calls, or a JavaScript batch, for this sequence. ID-based operations
are scoped to editor content; they cannot modify toolbars or dialogs. Missing or
duplicate IDs produce explicit errors rather than selecting an arbitrary node.
Transient cursor/line-number markup is excluded from HTML reads. Content
replacement clears stale multi-cursors and rehydrates notes and media controls.

## Replies and failure handling

Successful replies are `Result: ...`; failures are `Error: ...`. Strings are sent
as text; objects/arrays are JSON. Requests and replies are UTF-8 and NUL-delimited,
as before; literal NULs in string replies are escaped as `\0`.

A save failure can leave the source written while the companion failed: the two
filesystem writes are not a transaction. A timeout does not cancel host work.
Check the result before reporting success, and inspect current content before
retrying insertions so a lost reply does not cause duplicated content. For a
future skill, prefer stable-ID updates over blindly repeating insertions.

### Passive reference session (typed, insert only)
The separate local Start SIP Passive Reference Session command requires explicit operator approval and its actual hello advertises only link payloads. See the AI command client guide for an indexed source JSON example. Both structured Node and Tcl clients support it against VS Code when granted. No remote link opening, source editing, Save, arbitrary commands or other content in this session; existing notes/media and Tk sessions do not gain link authority. Local passive reference clicks require validated human action; native external URL confirmation shows exact target and checks fresh editor state.
