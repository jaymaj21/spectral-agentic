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
