# Annotate native Spectral code through SIP/1

AI handoff guide for spectral_on_barebones.tk (Tcl/Tk), 31 December 2026.

Use this live workflow to add rich explanations to a locally open native source/HLT pair. The compiler-visible source must remain byte-for-byte unchanged. SIP is a constrained insertion protocol, not remote Tcl execution. Native Tk deliberately has fewer grants than the VS Code listener.

## Give the AI this request

> Follow SPECTRAL_NATIVE_SIP_ANNOTATION_GUIDE.md for the exact local source I designate. Read its authorized callers and tests as needed. I have opened that file in native Spectral and will start the appropriate authenticated SIP session. Use the shipped structured client only. Add insightful notes at verified current source positions, focusing on invariants, decisions, data flow, edge cases and worked examples. Preserve every existing annotation and every source byte. Send small batches, validate receipts and current revisions, and stop on ambiguous locations or uncertain results. Save only if I authorize it and the session explicitly grants it. Report source hash comparison, the actual placements and anything requiring my review. No publishing, arbitrary commands or file access via SIP.

Choose a revealing case rather than annotating every line. Derive the explanation from code, not function names. Distinguish an observed test result from a deduction.

## 1. Human setup

First use a disposable working copy including source, its conventional .hlt companion and relevant local assets. Open the named saved plain source in native Spectral. If an orphan HLT has no corresponding source, first deliberately save it locally to create the suffixless source, then reopen a normal pair; reconcile any mismatch before starting. Stop any legacy unrestricted Tcl command server.

The native SIP interface is experimental and defaults to off. Set the opt-in variable before launching the normal editor process, e.g. from PowerShell in development_tools/JMWrap if wish.exe is on PATH:

```powershell
$env:SPECTRAL_EXPERIMENTAL_TK_SIP = '1'
& wish.exe .\spectral_on_barebones.tk
```

Otherwise launch using your usual command in that environment. The flag exposes **SIP (experimental)**; it does not itself open a listener. Choose the appropriate menu action and accept the local confirmation:

| Menu | Native grant |
| --- | --- |
| Start authenticated note-only session | Literal note insertion; no remote Save |
| Start authenticated notes + current companion Save | Notes and explicitly saving the bound HLT companion only |
| Start authenticated passive-reference-only session | Literal HTTPS/editor-ID references only; no notes, no Save; local Node needed for fixed reference validator |

The editor displays a random loopback port and copies its token to the clipboard. Securely provision the client shell on the same machine:

```powershell
$port = 32123 # replace with the actual displayed port
$env:SPECTRAL_SESSION_TOKEN = (Get-Clipboard -Raw).Trim()
Get-FileHash -Algorithm SHA256 -LiteralPath 'C:\work\example.cpp'
```

Record the source hash. Never print the token or place it in chat, JSON, arguments, logs or source control. Give the authorized local AI the port, path to the source, and client path, provisioning its environment securely. A cloud AI cannot connect to your private local loopback; it can generate JSON requests for a local user/agent to send. Do not expose or tunnel the listener.

Client: development_tools/JMWrap/sip_client.tcl (Tcl 8.6). Alternative: development_tools/SpectralHtmlEditor/Spectralweb_vscode/sip_client.cjs (Node); identical CLI syntax. The client inserts authentication and framing. Each input is one strict UTF-8 JSON object without BOM or token field; use a real serializer.

## 2. Authenticate and verify capabilities

hello.json:

```json
{"v":1,"id":"hello-native-1","op":"hello"}
```

```powershell
tclsh .\sip_client.tcl --check-json .\hello.json
tclsh .\sip_client.tcl $port --json .\hello.json
```

First command checks JSON locally, with no connection. Second sends it. Confirm ok:true, expected result.name, opaque result.doc, result.revision, grants, payloadKinds, positionKinds, indexSpaces. Use the actual values. A note session returns rich.insert and note; Save additionally requires document.save. Never assume a grant because the client's schema recognizes a payload. SIP does not authorize unrestricted source reading; read the separately authorized local source file yourself.

## 3. Plan exact source anchors

Record the function, unique nearby expression and source coordinate for each proposed note. Verify against the actual saved source. Prefer a boundary after a relevant branch or at the end of its line, rather than splitting code.

SIP source coordinates count 1-based lines and 0-based Unicode scalar columns, not UTF-16 code units or display widths. Tabs count one; CRLF one logical newline. 2.3 means line 2 offset 3; 2.end means end of line 2; end means exact source EOF. Source-space affinity before-rich or after-rich selects the side of zero-width existing rich material. Use true editor-edge start/end only if advertised. Never send Tcl arithmetic, script substitutions, guessed cursor positions, or unadvertised editor-space indexes.

For a geometric search, explain why a bound permits pruning; trace one input and the comparison; note the equality/tolerance case. For a retry protocol show a concrete request-ID trace. Derive exact coordinates from the current file, not examples in this guide.

## 4. Insert notes

insert-notes.json (replace doc/revision with actual hello values and the illustrative positions with verified positions):

```json
{
  "v":1, "id":"native-note-batch-001", "op":"insert",
  "doc":"ACTUAL_DOC", "baseRevision":"ACTUAL_REVISION",
  "items":[
    {
      "target":{"kind":"index","index":"2.3","space":"source","affinity":"after-rich"},
      "payload":{"kind":"note","id":"ai-note-001","text":"Invariant: explain why this boundary preserves the current search bound."}
    },
    {
      "target":{"kind":"index","index":"8.end","space":"source","affinity":"after-rich"},
      "payload":{"kind":"note","id":"ai-note-002","text":"Worked example: describe the input, intermediate state and result here."}
    }
  ]
}
```

```powershell
tclsh .\sip_client.tcl --check-json .\insert-notes.json
tclsh .\sip_client.tcl $port --json .\insert-notes.json
```

For a same-line batch, suppose the source indices are 2.12, 2.3, 2.7, 2.3 in request order. All four refer to the immutable original source revision. Earlier rich inserts occupy editor indices but do not shift the specified source indices; the two 2.3 items at the same exact native cut appear in request order. Their affinity chooses the side of pre-existing rich atoms. Do not increment the later requested offsets or feed these source coordinates to legacy rich-inclusive insertion commands. On a subsequent request, use the returned revision and recompute source indices if source code changed.

The native note is a clickable N button with literal text, not Tcl, HTML or source. Use unique request IDs and annotation IDs. All items in a batch refer to one pre-transaction revision; start with one, then batches of approximately 3–10. Require an ok:true matching receipt, expected applied/richItemsAdded counts and insertedIds, sourceChanged:false and sourceBytesAdded:0. Use the actual returned revision in the next request. The human should inspect the buttons.

Native passive references are a distinct link-only session: use the literal link request examples in the shared Spectral-AI-Command-Client-Guide.md only if hello confirms link. It doesn't navigate remotely and cannot Save.

**Native diagram limitation:** barebones cannot render inline SVG. Prefer a real PNG raster diagram, inserted locally by the native editor or via I/EI records as described in SPECTRAL_NATIVE_HLT_ANNOTATION_GUIDE.md. Current native sessions do not grant remote SVG, styled-text, media/image staging or source insertion. Never use legacy eval as a workaround.

## 5. Persist and verify

The human can review and use local native Ctrl+S. If explicitly authorized and document.save is granted, use the exact latest revision:

```json
{"v":1,"id":"native-save-001","op":"save","doc":"ACTUAL_DOC","baseRevision":"LATEST_REVISION"}
```

```powershell
tclsh .\sip_client.tcl --check-json .\save.json
tclsh .\sip_client.tcl $port --json .\save.json
```

Remote Save is limited to the current bound HLT under its existing name; it never accepts paths, Save As or a source-writing grant. It requires an exact saved named source and verified supported native passive rich state. Unsupported layouts may require local review and Ctrl+S. Inspect the actual persistence result. Independently hash the plain source again and require exact equality. Reopen a disposable saved source/HLT pair, click notes and confirm intended content and placement. Do not treat a successful network response alone as physical GUI proof.

## 6. Handle refusal safely

- Exit 0: validated matching successful response; inspect operation-specific fields.
- Exit 2: matching structured refusal. STATE_UNCERTAIN and SAVE_PARTIAL do not prove nothing changed.
- Exit 3: local validation/setup failed before sending.
- Exit 4: outcome uncertain after attempted write; stop and inspect the local state.
- Never automatically retry after an attempted insertion/Save with uncertain outcome. If the source drifts or the document/revision changes, re-plan from the current verified state; do not guess, force a stale request or invent capabilities.

The human can choose **Undo latest SIP insertion batch (local)** only if exact current state permits the bounded inverse; committed sidecars are retained. This is not ordinary remote undo. Finally choose **Stop SIP session**, clear clipboard if it still contains the token, and remove the token variable from the client shell:

```powershell
Remove-Item Env:SPECTRAL_SESSION_TOKEN
```

Report the exact file, note count/anchors, before-after source hash, Save status, refusals and manual checks. Current native SIP has been exercised through real loopback and actual headless controller tests; physical Windows/Tk GUI validation remains separate.

## See also

The full shared **Spectral-AI-Command-Client-Guide.md** and canonical spec/client examples in development_tools/spectral-protocol/ provide the exact additional payload schemas and client options. This native guide and actual hello grants take precedence over capability examples for other editors. Use **SPECTRAL_NATIVE_HLT_ANNOTATION_GUIDE.md** for offline native illustrations and notes.

### Review the resulting native annotations

In recent builds, Navigation → **Inspect annotations (read-only)** lists the current note buttons and other rich atoms with their native Text positions. Select a row and Locate to go to that exact cell without activating it, then click the N button locally if you want to read the note. Refresh if the editor or mapping changed. Native Text coordinates include embedded objects; they are not SIP source-space offsets. This navigator does not grant remote reads or insertion.

For an explicit local read-only inspection, select an ordinary N entry and press **Preview Note**. This only reads a verified canonical local .txt note within the currently named document folder, no symlink components below that folder, up to 64 KiB strict UTF-8. It displays a plain snapshot with controls escaped; no caret move, source change or remote grant. If the note is outside this scope, the human may inspect its trusted N button instead.
