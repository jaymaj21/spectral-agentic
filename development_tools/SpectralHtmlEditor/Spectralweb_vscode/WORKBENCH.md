# Spectral Workbench
## One entry point for rich code, visual review and AI augmentation
In VS Code, press **Ctrl+Shift+P** (or **F1**) and choose **Spectral Web:
Open Workbench**. Start with a source file or a saved project. Choose a
workflow, then a specific action. The Command Palette still offers every
individual Spectral Web command. Workbench is a local native menu, not an
additional server, scripting interface or file authority.

| Workflow | Typical task | What may change |
|---|---|---|
| Edit & explain | Open source as rich code, inspect explanations, record audio, save rich layer | Only explicit editor actions; existing guarded saves and recovery |
| Review & merge | Two saved versions, three-way merge, working copy vs Git or local Git history | Read-only review; optional NEW report or approved isolated pair |
| Source proposals | Inspect exact literal insertion, native readiness and explanation impact | Read-only previews; NEW JSON/pair, local reviewed unsaved source insertion, or one remote-staged proposal awaiting local review |
| AI augmentation | Notes, SVG, styled explanations, PNG/WAV, staged media or stop a session | Narrow typed insertion into the current named rich editor; optional separate current-name Save grant |

There is no automatic execution merely by choosing a category. Cancel
at any menu; no action will run. Current-document actions require the
same focused source/rich editor at launch and selection. If the intended
editor is not active, focus it and reopen Workbench. Independent saved-file
reviews do not require an active rich editor.

## 1. Open, enrich and save code
Open `MyClass.java` in the ordinary editor, then use **Edit & explain →
Open rich editor**. Spectral opens the companion `MyClass.java.html` (if
present). The compiler sees the source, not the rich markup. Add notes,
formatted text, diagrams, images or audio with the editor's local tools.
**Record audio explanation** invokes the existing locally authorized
microphone path. Rich Ctrl+S uses the existing guarded source/companion
save. **Inspect saved explanations for active pair** confirms the current
saved source and conventional .html companion without file pickers. This
inspects saved bytes only; use **Inspect captured explanations** for explicit
file selection. **Save rich HTML layer** is an explicit guarded rich companion
save action. Ordinary plain-editor Ctrl+S saves source without overwriting
the existing rich companion. Reopening can reconcile saved source with
preserved enrichments; unresolved material remains recoverable rather than
guessed. For an actual walkthrough, copy the shipped `kdtree.js` and
`kdtree.js.html` into a disposable folder and open the source.

## 2. Review code and rich changes independently
Save the versions you intend to compare. Use **Review & merge**:
- **Visual diff · two saved versions:** choose two source/HTML pairs; review
  source changes and annotation changes in separate lanes, navigate to
  verified anchors, inspect safe bounded visual media previews, optionally
  save a complete review audit to a new JSON.
- **Visual merge · three saved versions:** choose base/left/right. Make
  explicit source and rich conflict choices; verify the merged projection
  and context evidence. Only an additional native export choice and
  approval can produce a new isolated source/companion pair. The review
  never silently replaces the originals.
- **Paired visual diff / merge · conventional .html companions:** choose
  only two or three authoritative source files. The host checks each
  exact conventional source filename plus .html, source projection
  and metadata, then displays the exact local pair names and digest
  prefixes for a single explicit confirmation. The existing comparison
  opens read-only against those immutable snapshots. Legacy projection
  without metadata is labelled; mismatching or missing companions,
  stale metadata and changed/dirty files refuse. Use the explicit
  source/HTML review above for alternative naming or uncertain pairs.
- **Saved working copy vs Git:** compares saved disk content with a
  selected pinned revision, not staged changes or unsaved editor drafts.
- **Historical visual diff / merge:** use pinned local Git revisions without
  checking them out; historical export uses an explicitly selected new
  folder outside the input checkout.

Inert review views do not execute the original HTML's scripts. The original
Spectral companion can contain active markup, and an exported faithful
companion is not an HTML sanitizer. Open only trusted companions in the
actual editor. Explanation payload retention does not guarantee that the
description is still correct after source changes.

## 3. Review AI-proposed literal source insertions
Prepare an insertion-items JSON file as described in the
[AI Command Client Guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md).
Use **Source proposals** on saved, clean source/companion/items files:
1. **Review literal source insertion**: verify exact offsets and candidate
   against the saved bytes. Prefer exact raw projection. If old HTML uses
   normalized projection, explicitly select legacy mode only when appropriate.
2. **Check native insertion readiness**: read-only version and EOL check;
   a verified plan is not an edit.
3. **Review explanation impact**: inspect changed/uncertain contexts and
   expand lower-priority rows. **Save complete impact audit** for a fresh
   local JSON with every annotation record and exact evidence hashes.
4. **Export isolated literal proposal**: separately select a new output
   folder and explicitly review/authorize the new source and companion
   candidate; it does not save into the active editor or original checkout.

5. **Review and insert literal source**: a separate local action on the
   currently focused, named clean rich view. With Auto Save off, select a
   strict small JSON proposal, review every exact literal addition and
   approve insertion into the unsaved native and rich editors. A verified
   local recovery snapshot is retained. No implicit Save; review and use
   rich Ctrl+S only when ready. Default exact proof is conservative. A specific
   scope/legacy projection refusal can offer an additional explicitly chosen
   same-line source-only scope or unique legacy proof. The confirmation lists
   affected named line IDs/formatting scopes; exact live prepared markup and
   original anchors must all verify. Ambiguous or independently edited rich
   layouts still refuse; use the read-only/isolated review instead.

6. **Start AI source proposal session**: human confirms a source-proposal-only
   token; AI may send one bounded literal source proposal using Node or Tcl SIP
   client, no edit/Save. **Review incoming source proposal** revokes the token
   and stops its listener, verifies exact staged/current binding and candidate,
   and offers complete local approval. **Stop source proposal session**
   discards any pending proposal and revokes the listener. Proposal expires
   within five minutes; no direct remote mutation or automatic Save.

No live native source insertion is exposed through SIP, even if the file
plan or local review succeeds. Do not treat review or the audit as proof of source
correctness. An audit includes bounded code context snippets; choose
what to share with an AI.

## 4. Start a secure AI augmentation session
Focus your intended named local rich editor. Open Workbench and choose
**AI augmentation**, then the narrowest applicable capability:
- Notes only.
- Notes and validated static SVG.
- Styled explanations (adds bounded styled literal text).
- Image explanations (adds bounded static PNG).
- Audio explanations (adds bounded inline PCM WAV).
- Staged media explanations (adds in-memory bounded PNG/WAV stages).
On the next menu choose **Insert only (recommended)**. If you genuinely
need the AI to save its enrichments, choose **Insert + current-file Save**.
That variant allows only the normal companion save of the bound current
named document with source already confirmed saved, not source edits,
dirty-source Save, Save As, arbitrary paths or general evaluation. The
existing native consent dialog must still be accepted before a session starts.

Use the token from that dialog privately with the structured client; do not
paste it in public chat or a repository. Give a cooperating AI the
[standalone client guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md),
the local client invocation and its narrowly scoped session credentials
using your trusted local workflow. The guide explains exact `2.3`, `2.end`,
`1.0` and `end` insertion indexes, source/editor spaces, typed items,
revision checks, safe errors and Save. The session is not an eval protocol.
When done, focus its editor and select **Stop typed SIP session**; local
documents are not overwritten merely by stopping. For implementation and
limits see [SIP Runtime](SIP_RUNTIME.md).

Workbench intentionally does not expose the unsafe legacy prototype
evaluator, arbitrary command execution, remote bindings or raw HTML
execution. It uses only existing contributed native commands and their
separate checks. Desktop behavior, keyboard focus and GUI integration are
still awaiting an actual VS Code desktop run; the local command routing,
authorization selection, cancellation, source/companion guards and
filesystem operations have cloud regression coverage.

## Further reading
- [Semantic visual diff and merge](SEMANTIC_DIFF.md)
- [Source-safe clipboard](SOURCE_CLIPBOARD.md)
- [AI Command Client Guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md)
