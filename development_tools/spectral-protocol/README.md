# Shared Spectral remote-insertion and current-file Save design

This is the strict **SIP/1 revision 3** protocol for web/VS Code and Tcl/Tk. Requested as a production security direction, it now has a constrained Node runtime and experimental VS Code native-note/static SVG/bounded styled-text/inline static PNG adapter/session UI with separate clean-source Save grant. Both dedicated Node and Tcl structured clients are implemented and headlessly tested against that subset; an independent authenticated Tcl session/loopback is tested with a headless mock adapter, and experimental actual Tk opt-in controller now has real loopback/headless application proof, while native GUI verification remains pending; default off. Legacy evaluation compatibility is disabled by default and requires separate short-lived local developer opt-in; never use it as a fallback. Experimental native Tk now also offers a distinct locally approved passive-reference-only grant (exact source-neutral link insertion, no Save/navigation/notes/media), verified actual Node/Tcl loopback and protected local HLT persistence in the headless model. Do not confuse headless proof with native desktop certification.

- [Spectral Insertion Protocol v1](Spectral-Insertion-Protocol-v1.md): wire format, precise source/rich index notation, current-name Ctrl+S-equivalent Save, permissions, threat model and semantic checks.
- [Spectral AI Quickstart](Spectral-AI-Quickstart.md): a short local handoff for hello, verified indexed notes, optional current-name Save and safe stop. Start here, then consult the full guide.
- [Spectral AI Command Client Guide](Spectral-AI-Command-Client-Guide.md): self-contained handoff for an AI, with implemented Node and Tcl CLI syntax, concrete JSON templates, protected session-token injection, response/exit conventions, placement, insertions, media, Save, and uncertainty handling. Both dedicated clients are implemented, with the current indexed/edge native notes, separately disclosed static SVG, styled text, inline PNG and clean-source Save subset clearly distinguished from the planned protocol.

Static SVG validation and exact-placement oracle now drive the separately disclosed experimental Diagram sessions; native GUI parity pending. See SIP_STATIC_SVG.md there.

The accompanying JSON Schema and examples form a shared contract. Run from here with Python and jsonschema:

```sh
python validate-examples.py
python validate-client-guide.py
```

These verify wire/example shapes only. The [runtime status](../SpectralHtmlEditor/Spectralweb_vscode/SIP_RUNTIME.md) records the parser, token/revision/replay gates, loopback transport and native VS Code adapter tested using actual host entrypoints and a VM DOM harness. Existing prototype evaluation remains separate; no concurrent legacy/SIP listener in the same extension host. Future full-capability adapters should use a fixed dispatcher, strict parsing/authorization, insertion-only document editing plus current-name Save, source neutrality/byte checks, safe rich content handling and verified user-controlled persistence. Update the operator guide against actual tested Node and Tcl client implementations.


The separate VS Code **Source Proposal** session now stages one bounded literal
source-only request through Node or Tcl client (`source.propose`). It never
mutates or saves any document remotely. Only the separately invoked local
**Review Incoming Source Proposal** can revoke the proposal token, verify
exact current evidence and present complete local approval for unsaved
source/rich insertion. Tcl client shares the operation and verifies the pending receipt with the
fixed local Node SHA-256 helper (only this operation needs it); the Tcl/Tk
editor backend does not grant source.propose. See the AI guide for
exact receipt/expiry, no fallback and current support.

## Build a compact AI client kit from a verified release

From the full verified release root, create a new ZIP containing only the
allowlisted typed clients, bounded/readonly helpers, exact schemas/examples,
AI guide and kit manifest (no project source or legacy eval client):

```sh
python development_tools/spectral-protocol/build-client-kit.py . Spectral-AI-client-kit.zip --release-label "verified release identifier" --tcl-source-proposal
```

For a release before Tcl proposal client support, omit the last flag. Extract
the new ZIP and verify `CLIENT-KIT.sha256`; optional exact standalone audit
requires the full verified release and extracted kit roots:

```sh
node development_tools/spectral-protocol/audit-client-kit.cjs . path/to/extracted-kit
```

The kit can be handed to an AI independently of the full extension. No
listener, source file, credentials or command-server evaluator is included.
