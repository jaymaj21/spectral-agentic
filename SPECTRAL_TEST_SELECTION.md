# Spectral test runner: targeted checks without a false full pass

The default command still runs the complete supported core matrix:

```powershell
node check-spectral.cjs
node check-spectral.cjs --browser --tk --host
```

The optional groups remain explicitly requested. If you are working on one
part of the toolkit, list exact groups without running tests:

```powershell
node check-spectral.cjs --list
node check-spectral.cjs --list --browser --tk --host
node check-spectral.cjs --plan-json --optional-only --tk
```

Then select one or more exact labels. No arbitrary shell command or glob is
accepted. The selected groups run in their normal registration order; a
label from an optional group requires its corresponding flag.

```powershell
node check-spectral.cjs --suite "test_text_undo"
node check-spectral.cjs --suite "Fixed local PNG pixel proof (strict typed Node CLI)" --suite "Tk image semantic metadata codec (pure, no grant)"
node check-spectral.cjs --optional-only --host --suite "VS Code extension host"
node check-spectral.cjs --browser --suite "Headless browser, webview and standalone"
```

Add `--receipt-json` for an initial `SPECTRAL_MATRIX_PLAN` JSON line, a
machine-readable outcome line per suite (each bound to that plan digest), and a
final `SPECTRAL_MATRIX_RECEIPT` JSON line (log output still appears). These
include exact selected scope, plan label digest, platform/Node version via
plan, actual passed/failed/blocked counts and per-suite elapsed milliseconds.
An unknown label, duplicates or incompatible option combinations fail
before starting tests. No missing optional prerequisite is marked passed.
Exit code 0 = selected groups passed; 1 = failure/invalid selection; 2 =
blocked prerequisite(s) with no failures.

The plan digest binds exact labels, selected flags and platform/Node, not
the source tree or release ZIP bytes. Receipts are evidence for this invocation
only, not a reusable certification of a different checkout. A subset pass
does **not** certify the complete matrix; the runner marks that distinction
explicitly. For a release candidate, preserve the ZIP/patch digest, use a fresh
extraction, run the full default and separately requested optional groups,
and report actual Windows versus cloud results. No dependencies installed.
