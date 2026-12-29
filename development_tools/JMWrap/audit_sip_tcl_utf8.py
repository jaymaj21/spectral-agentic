"""Independent Python vs actual Tcl SIP strict UTF-8 and literal reader.

Exhaust every 1-byte and 2-byte string body and sample adversarial
boundary combinations for all 3-byte and 4-byte UTF-8 lead classes.
The driver is a test-only hex pipe, never a listener. No eval.
"""
from itertools import product
from pathlib import Path
import json
import os
import subprocess

driver = Path(__file__).with_name("test_sip_protocol_driver.tcl")
bodies = [bytes([x]) for x in range(256)]
bodies += [bytes([a,b]) for a,b in product(range(256), repeat=2)]
boundary = [0, 0x22, 0x5c, 0x7f, 0x80, 0x8f, 0x90, 0x9f, 0xa0, 0xbe, 0xbf, 0xc0, 0xff]
bodies += [bytes([lead,a,b]) for lead in range(0xe0,0xf0)
           for a,b in product(boundary, repeat=2)]
bodies += [bytes([lead,a,b,c]) for lead in range(0xf0,0x100)
           for a,b,c in product(boundary, repeat=3)]
bodies += [b"\\ud83e\\udd89", b"\\udbff\\udfff", b"\\u0000",
           b"\\ud800",b"\\udc00",b"\\ud800\\u0041",
           b"\\ud800\\ud800",b"\\udc00\\ud800",
           b"\\u0001",b"\\u001f", b"\\ufeff",
           b"\\uD83E\\uDD89", b"\\u00E9",
           b"\\uD83E\\uDD89\\n\\t"]
frames = [b'"'+body+b'"' for body in bodies]

def expected(frame):
    try:
        value = json.loads(frame.decode("utf-8", errors="strict"))
        if not isinstance(value,str) or any(ord(c)==0 or 0xd800<=ord(c)<=0xdfff for c in value):
            return "ERR BAD_JSON"
        return "OK "+json.dumps(value,ensure_ascii=False,separators=(",",":")).encode("utf-8").hex()
    except (UnicodeError, ValueError):
        return "ERR BAD_JSON"

p = subprocess.run([os.environ.get("TCLSH","tclsh"),str(driver)],
    input="".join("read "+f.hex()+"\n" for f in frames),
    text=True,capture_output=True,check=True,timeout=90)
actual = p.stdout.splitlines()
assert len(actual)==len(frames), p.stderr
count = 0
for i,(f,a) in enumerate(zip(frames,actual)):
    e=expected(f)
    assert a==e, (i,f.hex(),a,e)
    count += a.startswith("OK ")
print(f"Independent Tcl UTF-8/literal audit: {len(frames)} exact Python/Tcl results; "
      f"{count} accepted, {len(frames)-count} refused; all 1/2-byte bodies and "
      "3/4-byte boundary combinations; escaped supplementary scalar parity.")
