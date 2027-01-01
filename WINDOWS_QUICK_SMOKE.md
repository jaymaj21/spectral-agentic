# Spectral: quick Windows verification checklist

Cloud regression counts are not native Windows certification. Use a **fresh extracted complete source ZIP** in a disposable folder, not your working checkout. Keep the original code and companions safe. The complete Windows test matrix is in WINDOWS_SMOKE.md. These are the quickest targeted checks for the workflows that have recently changed.

## 1. Ordinary rich Copy and email (manual, 2–3 minutes)
- Open a disposable rich source in the VS Code extension and in standalone if used. Include literal leading tabs/spaces, adjacent highlights, a native note and an SVG.
- There should be **no Email HTML button**. Select the code and press Ctrl+C. Paste into your normal email client; indentation, line breaks and supported rich content should render.
- Paste the same clipboard into a plain code editor: literal code whitespace only, no annotation button/diagram label text. Paste into a disposable Spectral rich source and verify source text and complete multimedia remain intact.
- If an email client strips the inline presentation style, say which client, what whitespace collapses, and whether the plain text paste remains exact. Do not test on a live working source.

## 2. HLTdiff scrolling and alignment (manual + one optional suite)
- Compare old/rich HLT files containing different image sizes, especially an image taller than the viewport. Scroll up/down, near bottom, horizontally and across a diff; toggle synchronize scrollbars/auto-select, and recompute. The viewport should settle, not oscillate. Material formatting stays unchanged. An unmeasurable clipped row may remain unaligned until complete.
- If it hangs, tell us whether it is immediate, when scrolling, with auto-select, around tall images or on re-diff. No need to send private code unless necessary.
- From the extracted root (the directory containing check-spectral.cjs), optionally run only the native HLT suite:

    node check-spectral.cjs --tk --suite "HLT diff and merge with Tk" --receipt-json

## 3. Normal source and rich save (manual + optional suite)
- In VS Code edit plain source, Ctrl+S, then inspect clean rich view. Automatic reconciliation should refresh safely; otherwise Ctrl+Alt+Shift+R. A separately edited rich draft should offer a choice, not be silently overwritten.
- In Tcl/Tk create a disposable ordinary file, add a note and save. The prior same-folder stage refusal should not occur if the folder is writable.
- One focused native check:

    node check-spectral.cjs --tk --suite "Native Tk exact opened source and companion guard" --receipt-json

## 4. Optional native PNG transaction evidence
Only if you want to help finish the future native image grant: run this existing disposable physical Tk fixture. It tests exact default-geometry PNG placement, HLT persistence/restore and local rollback without granting remote image insertion:

    node check-spectral.cjs --tk --suite "Native Tk v2 local image transaction and HLT persistence" --receipt-json

Use the local working Tcl/Tk interpreter; if needed set the documented TCLSH environment path. Paste the final receipt line or error message into the conversation. A prerequisite-blocked suite is not a product failure. No need to run the lengthy whole matrix merely to give feedback.

## 5. AI augmentation
Use the native typed SIP command session and the included Spectral AI Command Client Guide, not the old arbitrary network evaluator. The local editor remains responsible for current document identity, safe consent, supported targets and visible source. Save uses only the separately granted current-name operation.

## 6. HLT merge preview
In the included three-way Lunar Data Pipeline fixture choose right and compound merges; bottom right should show preserved branch colors. In a disposable raw draft introduce a malformed style or span followed by valid styled text; refresh must show marked read-only recovery. Correct and refresh before Save.

## 7. Standalone and rich-first save
Open a proper saved HLT directly without its suffixless source and use
Ctrl+S. It must create the suffixless source. With an existing competing
source, decline once to confirm unchanged originals; then choose to save
rich and inspect the distinct previous-source recovery. In VS Code
open a saved Spectral HTML companion directly without its adjacent
source: decline or accept the explicit create-and-open choice. If plain
source exists and differs, directly selected companion opens its
verified original rich state; no write until local rich Ctrl+S.
From a plain saved source, Ctrl+Alt+Shift+R opens or reveals rich editor.

## Standalone browser editor
Open spectralMultiCursor.html locally in Chrome/Edge. Load a safe temporary rich document with notes and diagrams, use multicursors and line numbers, export HTML. Confirm the downloaded HTML opens/reimports without stale cursor or line-number nodes and retains source/notes/media. Confirm export does not remove cursors in the live editor. The browser may ask for a destination; status says download requested, not persisted. For reproducible deferred-read stale edit regression, run the optional browser parity test against a temporary fixture; Node headless tests alone do not certify real browser behavior.

### Native visual diff/merge rich lanes
Open saved-file Spectral Visual Diff, click Open source-aligned preview; inspect both original source positions, notes and diagrams, highlights and explicit unplaced records. Page through source/records; external input change must invalidate. In saved local three-way review, open original panes before resolving choices, then Open merged source-aligned preview only after verified output; change a choice and old merged pane immediately hides. Verify source exact and previews inert; native Save/export only through separate verified controls. This is approximate allowlisted presentation, not original active HTML execution.

## HLTdiff selected block orange outline
- Open a disposable two-way HLT comparison with several differences, including
  one with wrapped text or a large image. The current block should have a thick,
  bright-orange outer border in both primary panes; existing diff colours and
  rich formatting should remain visible.
- Step through differences with toolbar up/down arrows; both outlines should
  follow. Scroll, resize and recompute; clipped outlines should not show false
  end boundaries or introduce scroll oscillation. Native Tk optional HLT group
  also checks real placed overlay widgets without changing serialized material.

## Experimental rich-layout VS Code diff and merge
- Open the ordinary saved-file Visual Diff command, then **Open rich layout
  comparison (experimental)**. Compare copies with different rich text,
  SVGs, notes or code. Confirm both rich panes preserve visible formatting
  as far as safe-supported styles allow; orange current-change borders and
  a short gutter connector should track Previous/Next. Turn Link scrolling
  off/on and scroll either pane. Click a note button for its literal preview.
- Open Visual Merge Review, then **Open rich merge layout (experimental)**.
  Before resolving conflicts, only original branch panels should show.
  Resolve/apply choices and reopen; ancestor and actual verified merged rich
  output should appear below, merged on the right. Changing a choice must
  retire the old merged preview. Original source and HTML remain untouched.
- Verify on a disposable extracted tree. Native optional test includes these
  actual webviews: `node check-spectral.cjs --host --suite "VS Code extension host" --receipt-json`.
  The cloud-model test cannot certify native VS Code/Chromium visual layout.
- Native Chromium standalone actual layout fixture (no Java required):
  `node check-spectral.cjs --browser --suite "Native rich layout diff and merged browser preview" --receipt-json`.
  It exercises both two-pane and four-pane original-layout pages.

### Experimental standalone exact source mode (candidate only)
Open standalone local HTML. In Source file menu, open exact source (one named UTF-8 file) or bind current rich view to selected exact source if raw logical code agrees. Add a note/diagram, Download verified source: compare downloaded bytes to original including BOM, mixed CRLF/LF and spaces. Deliberate code change must show before/after local confirmation and only download after explicit approval; compare intended bytes. A late file read or edit during preview should refuse. Existing rich HTML save remains separate; after reopen use Bind. Previous rich recovery is only in-memory, download it before opening another document or reloading. This is not native-certified until actual browser test passes.

### Optional S3, offline launch
Standalone should launch offline without AWS SDK load. Only intentionally choosing S3 with complete configuration invokes local consent to the fixed vendor SDK. If you use an isolated test bucket, verify a canceled/failed SDK request leaves editor usable, delayed read never replaces newer edits, and successful replacement clears old source binding. No production bucket needed for core/local tests. Native external S3 workflow not cloud-certified.

### Standalone companion interchange
After binding an exact temporary source file and adding rich notes/diagrams,
choose **Download verified companion HTML**. Keep the original code as
the source; the downloaded <source>.html should open as a conventional
Spectral companion in the VS Code saved-file visual diff or rich editor.
Compare the exact source and retained notes. The static downloaded HTML
has no executed author script or network access; unsupported active/ambiguous
markup is refused. Change actual code; companion download must refuse until
the new source has been locally reviewed/downloaded and rebound. Ordinary
rich HTML save remains separate. No native desktop/browser pass claimed.
### Passive references
In the native rich editor use **Spectral Web: Insert Passive Reference**
to create a literal HTTPS reference or exact editor-ID target at an indexed
location. Source remains byte-identical; save/reopen and compare metadata.
Reference target in technical and experimental rich review is inert literal
text, never navigation. A local human native editor click to external HTTPS
asks exact URL confirmation. To exercise separately approved typed
link-only listener, follow the AI Command Client Guide; it cannot grant Save,
source edits or link navigation. Native Windows confirmation pending.

### HLTdiff passive reference carrier display
If a disposable HLT has a canonical generated reference sidecar or embedded
EN reference, compare it in HLTdiff. Its Ref button displays literal captured
label/target evidence only, with existing selected orange outline. It must
never open the target. Merge preview can display Ref and original token
remains exactly N/EN. Modify a captured sidecar on disk and attempt Save:
stale review should refuse, recompute. Ordinary other N notes and unknown
paths remain ordinary notes. Native window/serialization optional test
runs in the existing HLT diff and merge with Tk suite.

**Native local passive references:** With a named document containing a
typed reference in a local N/EN note, click its N button. The inspector
should show the label and exact HTTPS/editor-ID target, read-only, and
offer Copy exact target only. It must never open the URL or navigate to
the ID. The ordinary note viewer remains unchanged. If the typed carrier
is malformed/changed, the inspector should show a refusal, not load a
sibling .hlt. Save/reopen and confirm source text and original reference
remain intact. Optional automated physical check:
`tclsh development_tools/JMWrap/test_tk_passive_reference_inspector_native.tcl`.

**Local passive reference (experimental):** Open a saved named source in
barebones; stop any command listener. Insert > Insert Passive Reference
(experimental), enter a label and an HTTPS target (or editor ID), choose
source index (see default caret) and before/after enrichment affinity.
Inspect the new N button; no target opens. Compiler-visible text and source
bytes must remain unchanged. Save normally and reopen; confirm target still
read-only. In a separate unsaved test, Undo Latest Passive Reference (local)
removes only the most recent verified placement and retains its sidecar.
Open a dialog and change source or an existing note before submitting;
it must refuse the stale operation. Optional physical test:
`tclsh development_tools/JMWrap/test_tk_reference_local_ui_native.tcl`.

**HLTdiff captured rebased passive references:** Compare two HLT
documents in separate folders containing typed references (including an
embedded reference restored to a direct local text sidecar). Choosing a
right-hand reference in the merged bottom pane should show Ref and its
literal right-side label/target even with rebased relative paths. If raw
style definitions conflict, best-effort read-only preview should preserve
the inert Ref. Edit that captured sidecar externally and refresh: the stale
block becomes Ref? with target hidden, unaffected text remains, and merge
Save refuses until recomputation. Successful merge keeps the original raw
reference record and correct path; it does not embed or open the target.

**Experimental native typed reference listener:** In a disposable named
verified source, launch barebones with SPECTRAL_EXPERIMENTAL_TK_SIP=1 and
Node available. Stop other listeners / close any local reference dialog.
SIP (experimental) > Start authenticated passive-reference-only session
requires its own default-No consent. Use the client port/token and hello;
expect payloadKinds ["link"] and grants ["rich.insert"] only. Send a valid
typed HTTPS/editor-ID reference at a verified source index, retry identical
request ID, and verify only one inert N button. Note and Save requests
must fail. Click N to inspect target without launching; source unchanged.
Stop session, test local undo (sidecar retained), or ordinary Ctrl+S and
reopen. Switch to note-only only with new local consent; link now refused.

**Faithful rich review navigation:** Open Visual Diff > Open rich layout
comparison (experimental), or Visual Merge > Open rich merge layout.
Choose Show: Code / Enrichments / Formatting / Unpaired or All, inspect
explicit showing counts and omitted notices, then choose Jump to change.
Use Previous/Next or Alt+Up/Down when focused in the review/frame (not
inside a dropdown/entry). Code and rich changes should navigate by source
location, preserving original rich layout and thick orange current cue.
A one-sided change links nearby scroll context only, without an invented
opposite outline or connector. Confirm clicking an ordinary note shows
its literal preview and moving to another change clears the old note.
In four panes, branch and ancestor/merged rows navigate independently.

**Faithful rich merge choices (experimental):** Open a three-way Visual
Merge with overlapping source and rich annotation conflicts, then Open
rich merge layout (experimental). In the parent conflict selector choose
a literal alternative (e.g. Left branch), and confirm the original review
and refreshed rich branches/output advance to the same revision without
writing files. Resolve source first; changing source clears old rich
choices. For mixed order conflicts choose order before ordinary payloads;
changing an order retires the old payload choice. Changing a technical
radio without applying must retire the current faithful view. Dirty or
externally modified original files must refuse old actions. Explicit
export remains only in original technical review, with its separate
approval/new-folder guard. Optional physical native button proof is part
of the VS Code extension-host tests.

- In the experimental rich merge layout, select a valid single code conflict or a named competing note. Click **Locate conflict in branch panes**. The existing orange change should appear on both branch panes; a hidden change type should return to All changes. This action must not apply a choice or write anything. Select a conflict without an exact visual link; it should explicitly say location unavailable, leaving original evidence. Then choose a branch alternative and verify the preview-only flow as above.

- Legacy notes: with three copies of an older Spectral companion containing anonymous native note buttons and identical source, edit two separated old notes differently in left and right using the normal note edit UI (payload only). Open visual merge review, choose left for one and right for the other. The exact legacy-slot choice label should appear; the complete rich output preserves original IDs (none assigned), other enrichments and exact source. Export only to a new folder after explicit review; the receipt binds the anonymous-note-slot evidence. If notes share an ambiguous source anchor or another untracked markup/source change occurs, the narrow proof must refuse rather than assume an identity.

- In a merge of legacy note-only changes with identical source and unchanged non-payload structure, choose an exact anonymous-note conflict in the rich layout and use **Locate conflict in branch panes**. Both original notes should receive current outlines and a correspondence connector where visible; no note ID is inserted, no choice changes and no file saves. When a source/structural change or ambiguous repeated anchor prevents the complete original-slot proof, no exact Locate claim appears.
- For a verified legacy note payload-only merge, inspect the lower **Ancestor (base)** / **Verified merged rich output (not saved)** row after selecting explicit notes. Exact changed selected note slots should be paired with their ancestor, while an ancestor-retained choice has no changed marker. This is read-only; no ID assignment or source/companion Save.
- After the final exact anonymous note choice produces a verified merged result, use **Locate selected result in merged pane** for a changed selected payload. It should scroll the lower ancestor/output row, not the upper branches; choosing ancestor should instead show “Ancestor note retained in merged output; no changed output marker.” Neither navigation action applies a choice or saves a file.
- HLTdiff: compare rich documents with two or more separated changed regions and a note/reference payload between them. Choose left/right and both-order merge alternatives in a later hunk. The lower rendered selected-choice highlight should appear on the actual selected logical lines, not count serialized note newlines or overshoot. A manually edited, unsynchronized, recovered or stale rendered preview must not claim an exact selected marker.
- In the HLT lower preview, **Locate HLT** (instead of the old HLT-mode ReCenter no-op) should find the current exact selected rendered lines. Changing upper diff clears the old lower flash; click Locate HLT for the new record. If the selected alternative is empty, stale, unsynchronized or recovery-only it explains no verified marker is available. Plain-text merge still uses ReCenter.
- Under a locally explicitly enabled native link-only SIP session, run the exact Node/Tcl client examples for multiple reference insertions. Verify ordinary notes and remote Save remain forbidden, source/protected rich bytes unchanged until authorized insert, and repeat by request ID is exact replay. The digest optimization must never persist a cache across operations or weaken a timeout/grant; verify missing helper still refuses.

- Rich layout: use **Pick change** and click a visible code or enrichment indicator. The corresponding change becomes orange and synchronizes the appropriate pane; if indicators overlap, choose from the exact change list. Click outside an indicator (no selection), cancel with Esc, and verify ordinary note clicks still show the details. Test in both branch and lower merged rows and after scrolling/filter changes. No merge alternative or file should change.

- Rich layout: click a legacy long note to view complete or explicitly bounded literal detail. Choose a verified paired modified note and Compare selected notes; two distinct sides shown, no HTML interpreted, unpaired candidate only own note. Verify changing selection clears previous detail and neither file changes.
- HLTdiff: check raw merge Undo/Redo using Ctrl+Z/Ctrl+Y or native Tk redo binding. After explicit new choice (confirm discarding manual draft if necessary) or actual Rich->Raw sync, old-generation raw bytes must not be restored. Raw->Rich and Rich->Raw show intended direction and retain save/source guards; normal no-op rich sync retains raw manual undo. Rendered rich and plain modes keep their prior default undo policy.
- Standalone offline HTML: select code text and initiate a local attachment import; after moving caret, successful read inserts a rich attachment after the originally selected code, never replaces or changes plain-source projection. During SVG/file read edit then undo to same bytes, or open other document; the old read must refuse and not insert. Fresh valid SVG import still works. For recording, start at source caret, move caret without editing, stop and verify insertion at the captured end with audio/video tracks released; edit (or edit/undo) during recording, stop, verify no insertion and a local retained blob. Download before closing, clear only after confirmation. Cancel pending permission and ensure late stream stops. Other delayed operations remain separate; browser hardware tests not claimed.
- Native local v2 image proof: when explicitly available in local-only test, exercise valid image batch, clean refusal/rollback, uncertainty with retained sidecar, one-shot undo and stale undo. Source bytes, ownership, rich evidence and overview must still verify. Exact bounded digest reuse cannot persist across independent operations or relax deadlines/grants; measured cloud improvement is not physical Tk timing.

- In VS Code faithful original-layout comparison, check both outer overview rails show measured markers in actual source order where renderable, the viewport band follows scrolling, selected stop turns orange, grouped marker offers explicit choices, missing opposite side remains unmarked. Use filters and verify keyboard Jump still works. No merge source/companion write.
- Offline standalone: multi-cursor plain clipboard including literal '<', '&', tabs, spaces and CR/LF should insert exact source at the captured cursors. With slow clipboard permission, change cursor objects or edit/undo before completion; refused, not pasted elsewhere. Ctrl/Alt line-wise paste uses logical source lines including blanks, refuses rich/structured editor safely. Ordinary rich clipboard behavior is unchanged. Use native optional parity smoke to verify same-node cursors.

- Standalone Copy button: start a backward selection, copy whole document, then verify original selection and focus/scroll remain; clipboard rich flavor preserves leading whitespace and multimedia, plain flavor exact source. No HTML-only email button. Ordinary Ctrl+C unchanged.
- In standalone use genuine OS paste to add a native note/media from another Spectral rich document. New generated note obtains identity and working fixed click control; existing annotations remain unchanged. Cancel paste or switch file and verify no delayed hydration touches newer document. Actual trusted native input smoke must be on Windows/browser.
- AI client: open a disposable named source, use the new Spectral-AI-Quickstart.md for local typed note session, actual hello/indexed note and optional separate Save grant; never enable legacy evaluator or place token into an AI prompt.

### Linked rich review scrolling
- Select a paired change whose native positions differ between rich panes. With **Link scrolling** on, horizontal scrolling a long code line or scrolling inside a nested overflow panel must not vertically jump the other pane. Subsequent vertical document-level scroll should still follow measured matching context; an unpaired change must never invent an orange counterpart. Try both scroll directions, toggle link off/on without moving the caret, and verify no oscillation or surprise jump. A nested diagram's changed geometry should repaint cues while still preserving source/annotations. Actual native layout smoke remains distinct from Linux headless regression tests.

### Find visual changes
- In a rich visual diff or merge, type part of a changed code fragment or note in **Find**; matching stops and category counts should update, keeping only matching cues/overview stops. Use a punctuation string such as `[a]` (literal, not regex). Switch Code/Enrichments, check an unmatched query shows zero and clears the orange marker, then Escape or clear the search. Locate a verified conflict/result that is hidden by the query: filters should reset and the exact marker reappear. Search is only of displayed preview data, not a full-document search or proof of absent content.

### HLTdiff Find span
- In HLTdiff **Find...**, select Regexp and Ignore Case, search a differently cased term; the exact match should be selected. Try a multiline regexp (e.g. `abc\nDEF` if text contains this), repeated Find Next, reverse direction and switch Left/Right. A malformed regexp should produce a clear warning without changing the selected text or file. A zero-width regexp such as `^` moves to its actual match and leaves no false selected characters. Exact search for a leading dash is literal. This is search/navigation, not merge choice or save.

### Native AI/human showcase
- Run `development_tools/JMWrap/launch_hltdiff_ai_human.bat`. Select L for human input guard and R for the AI walkthrough, inspect the merged raw/rich panes, click four notes and view the PNG. Save only to a fresh target; see the full smoke guide for exact source checks.

### Standalone exact pair read-back
- Use **Source file → Download verified pair (ZIP)** then **Verify downloaded pair (ZIP)**; status confirms exact projection, and current editor remains unchanged. An unrelated/tampered ZIP refuses.

### Standalone closed verified pair
- Download a plain-source + native note pair, open another file, use **Open verified pair (ZIP)**, cancel once then confirm. Confirm exact source and native note popup, and previous rich recovery download. Unsupported style/media pairs refuse without replacing the editor.
