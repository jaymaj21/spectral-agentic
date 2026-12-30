# Spectral rich diff/merge showcase — exponential retry delay

This is a self-contained, deliberately small **real source + rich HTML** example
for the VS Code extension. It is the web counterpart of the native
`hltdiff_demo_3way`: same three-way review concept, actual source/companion
pairs, original inline SVG art and readable note explanations.

## Launch (Windows)

From the complete **Spectralweb_vscode** folder, double-click:

- `launch_spectral_vscode_diff.bat` — opens a two-way comparison of left/right.
- `launch_spectral_vscode_3way.bat` — opens the ancestor/left/right merge.
- `launch_spectral_vscode_html_diff.bat` — compares the two standalone HTML exports in the `standalone/` subfolder, without any source files or pickers.

The launchers use the local VS Code CLI and open the extension in an isolated
Extension Development Host with a temporary profile; your usual VS Code
settings and installed extensions are not modified. The special launch flag
opens only this bundled fixture folder and never supplies arbitrary file
paths to the extension. If VS Code asks about workspace trust, inspect and
trust only this disposable demo folder. If the CLI cannot be located, set
`SPECTRAL_VSCODE_PATH` to your local `code.cmd` or `Code.exe`.

The extension opens the actual source-aligned review and faithful rich layout
without four/six file dialogs. If automatic opening is unavailable, use
**Ctrl+Shift+P → Spectral Web: Open Rich Diff/Merge Showcase** and choose the
two-way, three-way or standalone HTML option. The source-aligned panel also has the **Open
rich layout** action. To rerun in an existing compatible extension, use the
same command. Temporary profile folders under `%TEMP%\SpectralShowcase-*`
can be removed after closing the isolated VS Code window if desired.

### Manual review with the earlier extension

If you already have a build without the showcase command, open the sample
folder and choose **Spectral Web: Compare Conventional Source/HTML Pairs**;
select `left/retry.js` then `right/retry.js`. The extension automatically
finds each `retry.js.html`. For three-way use **Spectral Web: Merge
Conventional Source/HTML Pairs** and select base, left, right source files
in that order. The explicit Visual Diff/Merge commands are for unusual
pairings and ask for both source and HTML per branch.

## What to look for

Each pair has a colored code header, explanatory note buttons, and a
source-neutral graphical retry curve with labeled axes and a cap line.

| Branch | baseMs | capMs | Growth factor |
| --- | ---: | ---: | ---: |
| Ancestor | 100 | 900 | 2 |
| Left | 125 | 700 | 2 |
| Right | 100 | 800 | 3 |

The left branch has an additional testing note; the right has a growth-factor
note and revised purple diagram. Both alter the same stable-ID cap-policy
note and disagree on the same source digit of the cap.

- In two-way **Rich Layout Diff**, use Previous/Next, Jump, the overview rails
  or Pick change. Filter Code or Enrichments; Find `cap`, and click **Read
  selected note / Compare selected notes** on the paired cap-policy note.
- In three-way, choose **Right** for the code cap conflict (800), then apply
  the remaining **Right** rich note choice. The verified merged source
  should retain independent left baseMs=125, right growth factor=3, cap=800,
  both one-sided notes and the revised diagram. The ancestor vs verified
  merged output appears in the lower rich row. All nine base/left/right
  source × note conflict choices are checked in the deterministic test.
- Try choosing a different cap from the note or diagram branch. This is
  intentionally a reason to review explanations for stale context, not proof
  that a note is scientifically/semantically correct.

For testing with your own two standalone Spectral HTML exports, use **Spectral Web: Compare Two Standalone HTML Files** and select left/right HTML. It compares derived editor logical text, not independently verified source bytes, and labels embedded metadata agreement or disagreement.

The original files are not overwritten. Save a merged result only via the
review's ordinary explicit isolated export workflow into a separate folder.
You can copy the fixtures elsewhere to experiment with your own edits.

The JavaScript files are ordinary runnable CommonJS:
```bat
node -e "console.log(require('./right/retry.js').retryDelay(10))"
```
Expected output: `800`. The HTML includes the exact code text as metadata and
in the editor div, with SVG and note content excluded from compiler source.
No external media, URLs, scripts or services are needed. `build-demo.cjs`
regenerates the eight deterministic fixture files if you want to reset them;
run it only in a disposable copy since it overwrites those eight sample files.

Cloud tests validate actual fixture projections, exact source/rich conflict
choices, merged output and host-model launch paths. Physical Windows VS Code
GUI is a separate smoke test.
