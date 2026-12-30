"""Build private self-contained safe AI client subset from a verified Spectral release.
No project source, session token, legacy evaluator, checkout or machine settings.
"""
import argparse, hashlib, re, zipfile
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('release',type=Path);p.add_argument('output',type=Path);p.add_argument('--tcl-source-proposal',action='store_true');p.add_argument('--release-label',required=True);a=p.parse_args()
root=a.release.resolve(strict=True);web=root/'development_tools/SpectralHtmlEditor/Spectralweb_vscode';tcl=root/'development_tools/JMWrap';protocol=root/'development_tools/spectral-protocol';files={}
def add(p):
    x=p.resolve(strict=True)
    if not x.is_relative_to(root) or not x.is_file() or p.is_symlink():raise ValueError(f'Unapproved bundle file: {p.name}')
    name=x.relative_to(root).as_posix();files[name]=x.read_bytes();return x
seen=set()
# These are only authored typed clients and local bounded/readonly helpers.
# Follow literal relative CommonJS dependencies within extension source.
def module(p):
    x=p.resolve(strict=True)
    if not x.is_relative_to(web.resolve()):raise ValueError('Client dependency outside extension root')
    if x in seen:return
    seen.add(x);add(x)
    if x.suffix not in {'.js','.cjs'}:return
    source=x.read_text()
    for rel in re.findall(r"\brequire\(\s*['\"](\.[^'\"]*)['\"]\s*\)",source):
        target=x.parent/rel
        resolved=next((q for q in (target,Path(str(target)+'.js'),Path(str(target)+'.cjs'),Path(str(target)+'.json'),target/'index.js') if q.is_file()),None)
        if resolved is None:raise ValueError(f'Missing literal local dependency: {rel} in {x.name}')
        module(resolved)
for name in ['sip_client.cjs','sip_prepare_png.cjs','sip_prepare_wav.cjs','sip_stage_asset.cjs','spectral-source-insertion-preview.cjs']:module(web/name)
for name in ['sip_client.tcl','spectral_sip_protocol.tcl','sip-v1.schema.json']:add(tcl/name)
if a.tcl_source_proposal:
    for name in ['spectral_sip_digest.tcl','sip_hash_bytes.cjs']:add(tcl/name)
for name in ['README.md','SHA256SUMS','Spectral-Insertion-Protocol-v1.md','Spectral-AI-Command-Client-Guide.md','Spectral-AI-Quickstart.md','spectral-insert-v1.schema.json','spectral-insert-v1.examples.json','build-schema.py','make-examples.py','validate-examples.py','validate-client-guide.py','validation.txt']:add(protocol/name)
for name in ['build-client-kit.py','audit-client-kit.cjs']:
    if (protocol/name).is_file():add(protocol/name)
readme=f'''# Spectral safe AI command client kit

Release: {a.release_label}. This private bundle contains the typed client
programs, local bounded/readonly preparation helpers and the exact protocol
schema, examples and comprehensive AI guide from that verified release. It
contains no annotated project source files, active editor, listener, session
token, machine settings, Git checkout or legacy executable command client.

Start with `development_tools/spectral-protocol/Spectral-AI-Quickstart.md`; give the AI the full
`development_tools/spectral-protocol/Spectral-AI-Command-Client-Guide.md`
and the client directory/bundle. Human must already open the intended named
Spectral editor and explicitly start the appropriate local SIP session and
provide port/token securely. No client starts a listener, guesses identifiers,
executes payload, uploads content elsewhere or chooses arbitrary paths. The
`hello` capabilities at the actual server are authority, not examples/schema.
A separately locally approved passive-reference session is link-only; it is
not a grant to navigate, Save, edit source, or insert other payload kinds.
VS Code and experimental native Tk can grant links in a distinct locally
approved session; the default native note / notes + Save grants never do.
Use only the payload kinds reported by the actual hello.

From `development_tools/SpectralHtmlEditor/Spectralweb_vscode`:
`node sip_client.cjs PORT --json request.json`, token only through protected
`SPECTRAL_SESSION_TOKEN` environment. `sip_prepare_png.cjs`, `sip_prepare_wav.cjs`,
`sip_stage_asset.cjs`, and `spectral-source-insertion-preview.cjs` are the safe
bounded helpers; executable code insertion remains subject to current grant
and explicit local review. The preview helper is read-only on named user files.
The full extension/editor and native review/export commands are in the full
source release, not this kit. Some guide paths point to that full toolkit.

From `development_tools/JMWrap`: `tclsh sip_client.tcl PORT --json request.json`.
{'Tcl source proposal receipt verification needs the included fixed local Node digest helper only for that operation; existing typed rich operations still use standalone Tcl. The Tcl/Tk backend itself does not grant source.propose.' if a.tcl_source_proposal else 'Use the Tcl client only for capabilities explicitly supported by its guide; this kit does not claim Tcl source proposal support.'}

The kit manifest records exact bundled file hashes. Verify before use. All
native desktop validation remains subject to the provided release report.
'''
files['CLIENT-KIT.md']=readme.encode();files['CLIENT-KIT.sha256']=''.join(f'{hashlib.sha256(data).hexdigest()}  {name}\n' for name,data in sorted(files.items())).encode()
with zipfile.ZipFile(a.output,'x',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for name,data in sorted(files.items()):z.writestr(name,data)
print(f'{len(files)} bounded allowlisted kit files, {a.output.stat().st_size} bytes')
