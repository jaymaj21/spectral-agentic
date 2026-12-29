# Local Testing Instructions

These steps assume VS Code is installed.

## 1. Open The Extension Project

Open the extension checkout root in VS Code: the folder containing `package.json`
and `extension.js`. This applies to both the workbench extension directory and
the public repository checkout.

## 2. Check JavaScript Syntax

From a terminal in the extension checkout root, run:

```powershell
npm run lint
npm test
```

There are no npm dependencies for this prototype.

The Node host-adapter regressions also compare actual disposable source file bytes
after annotation-only and intentional rich saves (LF/CRLF, indentation, trailing
spaces, Unicode, long blank runs, no final newline), verify explicit recovery
for ambiguous lossy projection edits, and check stale-companion reopening.

The native extension-host suite adds an actual rich-webview source edit with
CRLF, tabs, blank lines and a note. Run it from the full snapshot root with
`node check-spectral.cjs --host`; it requires VS Code desktop. The optional
`python test/audit-kdtree-dom.py` from this extension root needs Python lxml and
checks source projection and all 24 notes/21 SVGs on the supplied walkthrough.

## Optional native suites and Windows handoff

From a freshly extracted **full** Spectral ZIP (not your active checkout):

```powershell
node check-spectral.cjs
node check-spectral.cjs --browser --optional-only
node check-spectral.cjs --tk --optional-only
node check-spectral.cjs --host --optional-only
```

Without `--optional-only`, the requested optional groups run after all
core groups. Use explicit native executable paths for unusual installs:
`$env:VSCODE_PATH = 'C:\Program Files\Microsoft VS Code\Code.exe'`
and `$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`
(adjust to the actual installed path; no quotes inside the value).
The browser also needs Java on PATH and the bundled PlantUML jar. Tk
needs Tcl/Tk 8.6, Thread and a graphical display; Linux without DISPLAY
uses xvfb-run. Native Linux VS Code needs DISPLAY or WAYLAND_DISPLAY.
Nothing is downloaded or installed by the test runner.

A missing local browser, absent underlying Chromium executable, missing
Java or missing desktop VS Code/display is **BLOCKED**, not a product
test failure or a pass. An actual assertion or unknown probe failure
is **FAILED**. The aggregate exit code is 0 when all requested suites
passed, 1 for a failure, 2 when a requested group was blocked but none
failed. Unrequested groups are SKIPPED. The native host requires final
completion after all fixture assertions, not an earlier PASS banner.
For the manual smoke workflow see [WINDOWS_SMOKE.md](../../../WINDOWS_SMOKE.md).

## 3. Launch The Extension Host

In VS Code:

1. Open `Run and Debug`.
2. Choose `Run Extension`.
3. Press `F5`.

This opens an Extension Development Host window.

## 4. Open A Test File

In the Extension Development Host:

1. Open a writable test folder.
2. Create `Myclass.java`.
3. Add repeated words and a few indented lines.

Example:

```java
public class Myclass {
    public static void main(String[] args) {
        int count = 0;
        count = count + 1;
    }
}
```

## 5. Open The Spectral Web Editor

With the file active:

1. Press `Ctrl+Shift+P`.
2. Run `Spectral Web: Open Rich Editor`.

Alternatively use `Open With... -> Spectral Web Rich Editor`.

## 6. Exercise The HTML Layer

In the editor:

1. Select text and apply bold, italic, underline, and clear formatting.
2. Use the remove bold, remove italic, and remove underline controls on formatted selections.
3. Use `Bold L` and `Bold R` and confirm longer words are half-bolded.
4. Apply each of the seven highlighter swatches.
5. Type a regex into a colored search box and press Enter.
6. Enable `Results`, repeat a regex search, and confirm the results panel lists clickable matches with context.
7. Use `H*` with multiple regex lines and confirm several colors are applied.
7. Select text and press `Ctrl+1`; confirm search box 1 receives/focuses the selected text if the host does not intercept the shortcut.
8. Press `Ctrl+Alt+/` and confirm the multi-regex popup opens.
9. Use `Clear Highlights` or `Ctrl+Alt+C` and confirm temporary highlights are removed.
10. Highlight a few lines, use `Keep HL Lines`, and confirm only highlighted lines remain.
11. Recreate the sample, highlight a few lines, use `Delete HL Lines`, and confirm highlighted lines are removed.
12. Repeat the highlighted-line operations with `Ctrl+Alt+Shift+K` and `Ctrl+Alt+Shift+D`.
13. Select several lines, press `Tab`, and confirm all selected lines are indented by four spaces.
14. Press `Shift+Tab` on the selected lines and confirm indentation is removed.
15. Place a caret with no selection, press `Tab`, and confirm four spaces are inserted.
16. Press `Shift+Tab` after those spaces and confirm they are removed.
17. Select text and try `UC`, `LC`, `TC`, `camel`, `snake`, and `kebab`; confirm each replaces the selected text with the expected case form.
18. Enter text such as `v007 item-2 plain5`, select it, click `Incr Int`, enter `v\\d+|item-?\\d+, 2`, and confirm only matching integers are incremented with padding preserved.
19. Select a sentence and click `WC`; confirm the status bar shows the word count.
20. Type literal text like `<strong>bold</strong>`, select it, press `Ctrl+i`, and confirm it becomes bold HTML.
21. Place the caret with no selection, click `HTML`, enter `<em>inserted</em>`, and confirm parsed HTML appears at the caret.
21. Type Markdown such as `# Title`, `**bold**`, and a fenced code block, click `Render MD`, and confirm it becomes HTML.
22. Select part of the rendered content, click `Copy MD`, paste into a plain-text scratch buffer, and confirm the selection appears as Markdown.
23. Clear the selection, click `Copy MD`, paste into a plain-text scratch buffer, and confirm the whole editor is exported as Markdown.
24. Insert a small inline SVG with `HTML` and confirm it remains as ordinary rich editor content.
25. Click `JS Cmd` or press `Ctrl+q`, enter `snake`, and confirm the selected text is transformed to snake case.
27. Reopen `JS Cmd`, press `ArrowUp`, and confirm command history recalls the previous command.
28. Reopen `JS Cmd`, press `Esc`, and confirm only the popup closes.
29. Use `JS Cmd` with `flattenParagraphsInEditor`, `removeEmptyLinesFromEditor`, or `removeAllButtonsFromEditor` on suitable sample HTML and confirm the DOM cleanup occurs.
24. Place the caret in the editor, click `+ Media`, pick an audio or video file, and confirm it is inserted at the caret.
25. Press `Ctrl+S`, reopen the companion HTML, and confirm the saved video still plays.
26. Use `JS Cmd` with `media` and confirm it follows the same file-embedding path.
27. Confirm the toolbar area starts hidden, press `Ctrl+b` to show it, then press `Ctrl+b` again and confirm it hides.
28. Press `Ctrl+Alt+S`, make an edit, then use `Ctrl+Alt+z` and confirm the snapshot is restored.
29. Use `Redo Snap` or `Ctrl+Alt+y` and confirm the later state returns.
30. Select a multi-line paragraph, click `Reflow`, enter `40`, and confirm selected text is rewrapped near that column. Repeat through `JS Cmd` with `reflow(60)`.
31. Select a word, click `Explain`, enter explanation text, and confirm the selection receives a dotted underline with the text as tooltip.
32. Repeat with `Ctrl+Alt+1`.
33. Press `Ctrl+Alt+n`; confirm line numbers appear.
34. Press `Ctrl+S`, reopen the companion HTML, and confirm `.line-number` spans were not saved.
35. Toggle line numbers off and confirm they disappear.
36. Click `Reverse Lines` with no selection and confirm all lines reverse while inline markup stays attached to each line.
37. Select a few adjacent lines, click `Reverse Lines`, and confirm only that selected line block reverses.
38. Place the caret on an indented formatted line, run `y` from `JS Cmd`, paste into an HTML-aware target, and confirm formatting plus indentation survive.
39. Place the caret on another line, run `d` from `JS Cmd`, and confirm the line is copied to the clipboard and removed from the editor.
38. Use `JS Cmd` with `showInsertAtIndexPopup()`, enter `2.0` on the first line and text on following lines, and confirm the text appears at the start of line 2.
39. Use `JS Cmd` with `showCursorAtIndexPopup()`, enter `1.end`, and confirm a cursor appears at the end of line 1.
40. Use `JS Cmd` with `showSelectByIndexPopup()`, enter `1.0` then `1.end`, and confirm line 1 is selected.
41. Place the caret after `{`, press `Enter`, and confirm the new line is indented one extra level.
42. Place the caret between `{}` and press `Enter`; confirm the caret lands on an indented middle line and `}` moves to the following line.
43. Type `{` in normal editing and confirm `{}` is inserted with the caret between.
44. On an indentation-only line, type `}` and confirm one indentation level is removed before the closing brace is inserted.
45. Use `Find & Replace` to replace a repeated text token.
46. Use `Sanitize` on indented content and confirm leading spaces are preserved visually.
47. Add `mprewriter.scope_START(42);` on its own line, click `Instr Clean`, and confirm the probe is removed while line breaks remain sensible.
48. Create several consecutive blank lines, run `tidyBlankLines()` from `JS Cmd`, and confirm they collapse to at most two blank lines.
49. Select a word, click `Target`, select another phrase, click `Link`, then click the created link and confirm the target is selected.
50. Select text, click `Ext Link`, enter a URL, and confirm the selected text becomes an external link.
51. Double-click `count` and confirm all whole-word occurrences are highlighted.
52. Press `Ctrl+M`, enter a note, and confirm a small note button is inserted.
53. Click the note button and confirm the popup reopens with the note text.
54. Select formatted content with a note or internal link, copy, and paste into an HTML-aware target; confirm formatting/metadata survives without cursor or line-number spans.
55. Insert or paste an image, select it, use `Iconize Images` or `Ctrl+Alt+P`, and confirm it becomes a reveal button.
56. Click the image reveal button and confirm the original image opens in the webview popup.
57. Save/reopen and confirm the image reveal button still works from the companion HTML.
58. Insert or paste another image, select it, use `Scale Images` or `Ctrl+Alt+p`, enter `50`, and confirm the image width is reduced.
59. Click `Help` and confirm a command popup opens and closes.
60. Select text, use `Attach` or `Ctrl+Alt+q`, and confirm the selected text becomes the download link label.
61. Select text and press `Ctrl+Alt+r`; confirm speech starts if speech synthesis is available in the webview, then click `Stop Speech` and confirm it stops.
62. Select several lines and click `Add n-Cursors`; confirm cursors appear at selected line starts.
63. Click `Add n-Cursors` with no selection, click inside the editor to add cursors, then click it again to exit cursor mode.
64. Type a character and confirm it appears at every cursor.
65. Press `Enter`, `Tab`, `Backspace`, `Delete`, `ArrowLeft`, and `ArrowRight` with cursors active and confirm each applies across cursors, including at explicit line breaks.
66. Copy plain text, paste with cursors active, and confirm it inserts at every cursor.
67. Copy formatted HTML from a browser or rich source, paste with cursors active, and confirm the HTML is inserted at every cursor.
68. Copy an image, paste with cursors active, and confirm an inline image appears at every cursor when the clipboard exposes an image file.
69. With no active cursors, put the caret on a line, copy several newline-separated words, press `Ctrl+Alt+V`, and confirm they append to successive line ends.
70. Repeat with `Ctrl+Alt+v` and confirm they prepend to successive line starts.
71. Place the cursor next to `{`, `}`, `(`, `)`, `[`, or `]`, press `Ctrl+Alt+M`, and confirm the pair is highlighted.
72. Open `Find & Replace`, check `Place cursors only`, enter a repeated token, and confirm cursors are placed at matches.
73. Select several lines and right-click `Add n-Cursors`; confirm cursors appear at selected line ends.
74. Click `Enum Cursors`; confirm labels are inserted as `#1`, `#2`, ... in visible left-to-right order.
75. Place cursors before spaces and click `Align /w Cursors`; confirm one following space/tab is removed per cursor, non-space characters are left unchanged, and the cursors remain active.
76. Place cursors after spaces and right-click `Align /w Cursors`; confirm one preceding space/tab is removed per cursor, non-space characters are left unchanged, and the cursors remain active.
77. Add cursors on a few highlighted/formatted lines and use `Ctrl+Alt+K`; confirm only those lines remain and their formatting survives.
78. Recreate the sample, add cursors, and try `Ctrl+Alt+K`; confirm it also keeps cursor lines.
79. Recreate the sample, add cursors, and use `Delete Lines` or `Ctrl+Alt+D`; confirm cursor lines are removed.
80. Click `Clear n-Cursors`.
81. Toggle `Editable` and `Wrap lines`.
82. Press `Ctrl+S`.

Expected result:

- `Myclass.java` is updated from the webview's plain-text projection.
- `Myclass.java.html` is written next to it.
- The companion HTML contains `<div id="editor"`.
- Reopening with `Spectral Web: Open Rich Editor` restores the rich HTML from `Myclass.java.html`.

## 7. Compare With `html2text.js`

The webview plain-text projection intentionally mirrors `html2text.js`. To compare manually, from the parent folder you can run:

```powershell
node html2text.js path\to\Myclass.java.html path\to\extracted.java
```

Then compare `extracted.java` with `Myclass.java`.

## Troubleshooting

If the command does not appear, make sure the opened VS Code folder is the extension checkout root containing `package.json`, then reload the Extension Development Host.

If the companion file does not appear, save from inside the Spectral Web editor with `Ctrl+S`.

## Optional standalone parity fixture

The webview suite runs from the extension checkout. To also compare against the
standalone browser editor, set `SPECTRAL_STANDALONE_HTML` to the absolute path of
`spectralMultiCursor.html` before running `npm run test:browser`. The workbench
uses its sibling standalone file by default; checkouts without that optional
fixture skip the standalone comparison.

## Live rich refresh regression (native Windows/browser)

Use a disposable source/HTML pair with one note on an unchanged line. Open the rich and source views side by side; edit a different plain-source line, save, and verify the rich view refreshes without reopening, the note remains, and companion bytes are unchanged until rich Ctrl+S. Repeat with the rich tab hidden: select it again after saving. For independent rich edits, choose Keep rich draft, then repeat and choose Merge saved source into rich draft. For divergent rich code, choose Review rich version: the native diff must show isolated copies; only explicitly choosing Use rich version in source buffer with Auto Save off may update the unsaved source buffer. Verify the saved source and HTML remain unchanged until rich Ctrl+S. Change source or note again before accepting an old review; it must refuse. Open a note popup and save from plain source; refresh must not discard the popup. The optional browser and actual native extension-host suites include live-refresh cases.

## Live divergent-source combined review (native Windows)

On a disposable annotated source pair, independently edit code in the rich view before its change reaches the plain editor, and save a different plain-source edit while the rich draft remains open. Choose Review combined version. Verify the isolated native source diff contains both disjoint code changes, and Review combined rich layer displays the preserved notes/media and only the source differences. The exact saved source, HTML companion, open rich draft and native source buffer must remain as before review. Inspect source-review.json and review-result.json in the new private .spectral-live-review-* sibling directory. Repeat with overlapping edits; choose Resolve source conflicts, inspect the exact alternatives and choose each ancestor/plain/rich value. Escape cancels and emits no combined output. Edit the source, draft, review file or unsaved review document before choosing; the old choice must refuse. Repeat with a changed decorated anchor or repeated source edit: no stripped or guessed paired preview. The isolated candidate is not live commit authority; only the explicit local Use combined version in unsaved editors action (below) may adopt after fresh verification. No remote-save command.

## Pending asynchronous insertion and recording recovery (native browser/Windows)

On disposable enriched source, start + Media, + SVG, attachment/import, or PlantUML/host file read at a known caret. While file selection or conversion is pending, save a changed plain source: rich refresh must refuse/defer instead of resetting the pending insertion point. Complete the read without changing the original editor; the insertion belongs at its captured caret, not a newer caret. Repeat while changing the rich DOM, cancelling the picker, or delaying until expiration: old result must refuse with a retry message and no mutation, and later new insertion should work. Repeat with source-bearing HTML/text import and async clipboard/cursor operations. The old linewise clipboard operation refuses on enriched editors rather than flattening. Audio/video permission and conversion must keep the refresh guard busy. Change the rich DOM while recording, then finish: retained recording should be visible with Choose caret/Insert retained recording and a separate verified sibling media recovery if its container is supported and <=32 MiB; original files unchanged. Explicit rich Ctrl+S remains the only normal paired commit. The optional actual browser test includes a delayed FileReader and real DOM range.

## Combined adoption into unsaved editors (native Windows/browser)

In a disposable three-way combined review, read the isolated source diff and rich comparison. Keep the original rich tab visible; turn off VS Code Auto Save. Select Use combined version in unsaved editors. Confirm the actual source buffer and rich preview both contain the reviewed source and exact notes/media, native source Undo is available, and original saved source/HTML bytes remain unchanged until explicit rich Ctrl+S. Inspect adoption-result.json in the isolated review folder. Repeat overlap choice, BOM/CRLF/Unicode, original source already equal to proposed (only rich layer updates), and mixed EOL (must refuse adoption). Open a note popup or pending file/media action; generation-bound live probe must refuse before changing source. Test changing source, rich draft, review copy or dirty alias after review, native version race, disabled native editor or Auto Save on. If the native source edit happens but rich CAS refuses/times out, the source remains an explicit unsaved candidate and rich Save remains conflicted: inspect/undo, original copies recoverable, not silently saved or rolled back. Actual browser optional test verifies nonmutating detached probe, live CAS and rejection of stale/busy cases.
