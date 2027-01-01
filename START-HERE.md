# Spectral • a 12-week development brief

Help people read and review code as quickly as AI can write it. A reader should be able to follow an invariant, inspect a diagram, open a note and see what changed in a review. The same file must still work with ordinary compilers, editors and Git. Judge a feature by what a reader can understand or verify with it.

## First session

1. Work privately on the uploaded snapshot. Keep an immutable baseline. Check the file hashes in `BASELINE.sha256` before editing. Track your changes in a separate local Git repository inside your workspace if available. Keep a short progress file with the last revision, tests, open questions and next concrete task. Check that you can recover these files on the next run.
2. Run `node check-spectral.cjs` from the extracted root. Try the optional suites below individually. Report which commands actually ran, which failed and which prerequisites are unavailable. If you cannot run code or carry files between tasks, say so immediately and return a download of any work completed. Use a configured Codex cloud environment only if it can access this private snapshot.
3. Confirm you can deliver a private download with a small test report first. Confirm any saved schedule and the next run time. Start with a regression for stale HTML companions in the VS Code editor.

## Working rhythm

Aim for one small, reviewable development pass each weekday for 12 weeks, subject to usage limits. Avoid overlapping jobs. On Fridays, provide a dated private download through this conversation. Include a complete current source ZIP, a cumulative patch against the original transfer and a short report listing changed files, exact tests, known failures, remaining Windows checks and next priorities. Include new files in the patch. Test extraction and patch application against a fresh baseline. Include hashes. If no code changed, send the reason and the last good release reference. At week 12, summarize the results and ask whether to extend.

Keep releases usable even if earlier downloads expire. Exclude test logs containing local data, caches, credentials, Git internals and machine settings. Never publish, push, switch the user's branch, contact external services with code or enable remote access. Keep test listeners on loopback and shut them down. Work in the jmtools layout first. The public richcode repository mirrors selected validated web files later, with its own relative paths. Deliver changes for review before any integration. Never overwrite a newer local file with the snapshot. The two Oracle plugin copies have redacted connection settings. Never carry their placeholders into the user's checkout.

## Priorities and evidence

1. **A note edit must never overwrite someone else's code.** Create a source file with a companion, edit the source externally, reopen the rich view, change only a note, save and reopen. Also change the source while the view is open. Trace `loadInitialEditorHtml`, `applyWebviewChange` and `externalTextChanged`. Preserve the latest source and make displaced notes recoverable. Test ambiguous anchors, undo and cancellation. Show a failing test before fixing a confirmed defect.
2. **Prove that the rich layer stays out of source.** Compare actual saved file bytes before and after annotation-only operations. Cover notes, multiple highlights, SVG text, diagrams, raster images, links and inserted HTML. Include LF, CRLF, tabs, trailing spaces, blank lines, Unicode and missing final newline. Verify deliberate source edits still save. Repeat in multiple languages and test the AI command clients on disposable fixtures.
3. **Make enrichments reviewable.** In hltdiff, compare identical code with different embedded notes and styles. Then change adjacent code on one side and a note on the other. Test independent edits and conflicting edits against an ancestor. Inspect `hlt:to_plain_for_diff` and the saved HLT stream. Ensure reviewers can see source and annotation changes separately and together, resolve conflicts explicitly, keep unknown tokens and reopen the merged result.
4. **Make AI explanations trustworthy.** Reuse Tcl/Tk's existing verification and merge ideas. Flag stale explanations when their code changes. Preserve human edits, distinguish generated content, support review and undo, and expose a preview of the compiler-visible result. Keep the workflow useful for arbitrary code. The k-d tree is one example.
5. **Harden daily use.** Maintain parity across standalone, VS Code and Tcl/Tk where practical. Exercise plugins, keyboard input, multicursor changes, search, clipboard, recovery, accessibility, large documents and offline operation. Document platform gaps and reproducible packaging. Prioritize data loss and silent errors over new features. Avoid incompatible format changes without review.

## Map of the snapshot

Paths start at the extracted root.

- `spectral_documentation/` contains the paper, its main text and the advocacy video transcript. Read these for the design goals.
- `development_tools/JMWrap/` contains `spectral_on_barebones.tk`, the command server and clients, plugin scripts and syntax examples, helper sources, `hltdiff.tcl`, its guide, tests and three-way fixtures.
- `development_tools/SpectralHtmlEditor/spectralMultiCursor.html` is the standalone editor. Its sibling `Spectralweb_vscode/` is the active extension. Read its development log, parity tracker, testing guide and remote control documentation. Exclude the abandoned Spectral_vscode project.
- `development_tools/SPECTRAL_CODE_WALKTHROUGHS.md`, `kdtree.js` and `kdtree.js.html` describe and demonstrate enrichment.

## Test matrix

Use a disposable copy. On Windows the original snapshot passed all 11 groups with `node check-spectral.cjs --browser --tk --host`. This checks selected behavior. Native audio playback, actual clipboard ownership, full Tk editor interaction and third-party plugin integrations still need separate verification.

| Command | What it needs and tests |
| --- | --- |
| `node check-spectral.cjs` | Modern Node and Tcl 8.6 (`tclsh` or `TCLSH`). Runs 33 web tests, six Tcl scripts and 24 local TCP checks. No npm install required. |
| Add `--browser` | Java, bundled PlantUML and a headless Chromium browser (`CHROME_PATH` if needed). Tests the webview, exported companion and standalone editor. |
| Add `--tk` | Tk, `wish`, Tcl Thread and a display. On Linux without a display the runner uses `xvfb-run`. Check Windows-specific assumptions such as the unconditional `console show` in hltdiff if this fails. |
| Add `--host` | A working VS Code desktop executable (`VSCODE_PATH` if needed) and a graphical session. Opens, saves and reopens a fixture in a temporary profile. |

The archive is a development snapshot, not an installer. It includes both PlantUML jars and multimedia helper sources. Optional Windows executables, Tika, local registry databases, personal settings, unrelated projects and generated multimedia builds are omitted. Keep a separate list of tests that require Windows. If cloud tools are missing, continue with supported tests and include exact local reproduction steps with each download.

## AI annotation guides in every release
The root `skills/` directory always includes four handoff Markdown guides: the shared SIP client and direct HTML walkthrough, plus direct native HLT and authenticated native SIP workflows. Keep the two shared canonical documents in `development_tools/` and regenerate their rebased copies with `node development_tools/spectral-protocol/sync-authoring-skills.cjs --sync` after intentional changes. The two native guides are canonical in `skills/`. The read-only `--check` and core release gate refuse missing/stale guides, extra or symlinked skills files, and broken or escaping local Markdown links. No SVG is supported in native HLT; use real raster PNG.
