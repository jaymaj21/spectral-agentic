"""Independent byte-oracle audit for the Tcl/Tk protected source-save planner.
Synthetic byte strings only, no editor files, no execution of supplied data.
"""
from pathlib import Path
import os, random, subprocess
ROOT=Path(__file__).resolve().parent
rng=random.Random(871205)
def hx(b):return b.hex() or "-"
def logical(b):return b.replace(b"\r\n",b"\n").replace(b"\r",b"\n")
rows=[]
def dec(b):
    try:b.decode("utf8",errors="strict");ok=0 if b"\0" in b else 1
    except UnicodeError:ok=0
    rows.append(f"D {hx(b)} {ok} -")
for x in range(256):
    dec(bytes([x]))
for x in range(65536):
    dec(x.to_bytes(2,"big"))
for prefix in [b"\xe0",b"\xed",b"\xef",b"\xf0",b"\xf4",b"\xf5"]:
    for _ in range(240):
        dec(prefix+bytes(rng.randrange(0,256) for _ in range(2 if len(prefix)==1 and prefix[0]<0xf0 else 3)))
for text in ["","\ufeff","\ufeffα\r\n🦉","世界\r\nমধ্য","\uffff","😀🚀"]:
    dec(text.encode())
decode_n=len(rows)
def plan(old,new,expected):
    rows.append(f"P {hx(old)} {hx(new)} {hx(expected) if expected is not None else 'REJECT'}")
eols=[b"\n",b"\r\n",b"\r"]
for i in range(256):
    parts=[f"row{j}_α".encode() for j in range(8)]
    k=rng.randrange(len(parts));parts[k]=f"row{k}_🦉_TOKEN_{i}".encode()
    raw=(b"\xef\xbb\xbf" if i%2 else b"")+b"".join(p+(rng.choice(eols) if j<len(parts)-1 or i%3==0 else b"") for j,p in enumerate(parts))
    old_token=f"🦉_TOKEN_{i}".encode();new_token=f"🚀_REPLACED_{i}_β".encode()
    expected=raw.replace(old_token,new_token,1)
    plan(raw,logical(expected),expected)
for i in range(128):
    eol=eols[i%3];old=eol.join([b"first",f"row{i}_old".encode(),b"last"])+(eol if i%2 else b"")
    expected=old.replace(f"row{i}_old".encode(),eol.join([f"row{i}_new".encode(),b"inserted"]),1)
    plan(old,logical(expected),expected)
    # and intentional terminal newline removal, preserving other bytes
    if expected.endswith(eol):
        without=expected[:-len(eol)]
        plan(expected,logical(without),without)
for i in range(64):
    old=f"old{i}_A\r\nold{i}_B\nold{i}_C\rold{i}_D".encode()
    new=f"new{i}_E\nnew{i}_F\nnew{i}_G\nnew{i}_H\nnew{i}_I".encode()
    plan(old,new,None)
plan(b"single",b"single\n",b"single\n")
plan(b"single\r\n",b"single",b"single")
plan(b"",b"\xef\xbb\xbfnew\n",b"\xef\xbb\xbfnew\n")
payload=("\n".join(rows)+"\n").encode()
output=subprocess.check_output([os.environ.get("TCLSH","tclsh"),str(ROOT/"test_tk_source_guard_audit.tcl")],cwd=ROOT,input=payload).decode().strip()
assert output.startswith(str(len(rows))+" ")
print(f"Independent Python/Tcl source save audit: {decode_n} strict UTF-8/binary outcomes; {len(rows)-decode_n} exact raw source planning cases (mixed/uniform LF/CRLF/CR, BOM, astral, deliberate token and line edits, ambiguous refusals).")
