"""Independent Python/Tcl strict HLT base64 outcomes, actual shipped decoder."""
import base64
import os
import random
import subprocess
from pathlib import Path

rng = random.Random(281226)
cases = []
for size in list(range(129)) + [rng.randrange(257) for _ in range(300)]:
    raw = bytes(rng.randrange(256) for _ in range(size))
    canonical = base64.b64encode(raw).decode("ascii")
    wrapped = " \t\r\n".join(canonical[i:i+7] for i in range(0, len(canonical), 7))
    pos = rng.randrange(len(canonical)+1)
    for value in (
        canonical, " \t" + wrapped + "\r\n",
        canonical.rstrip("="), canonical + "=",
        canonical[:pos] + "!" + canonical[pos:],
        canonical[:pos] + "\u00a0" + canonical[pos:],
        canonical[:pos] + rng.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=") + canonical[pos+1:],
    ):
        cases.append(value)
cases.extend(["", "YQ==", "YR==", "YQ", "YQ===", "Y!==", "Y Q = =",
              "AA==", "AB==", "AAA=", "AAB=", "AAAA", "====", "A", "AA", "AAA"])

def oracle(value):
    compact = value.translate(str.maketrans("", "", " \t\r\n"))
    try:
        decoded = base64.b64decode(compact, validate=True)
    except (ValueError, UnicodeError):
        return "ERR"
    return "OK:" + decoded.hex() if base64.b64encode(decoded).decode("ascii") == compact else "ERR"

lines = "\n".join(s.encode("utf-8").hex() for s in cases) + "\n"
result = subprocess.run([os.environ.get("TCLSH", "tclsh"),
                         str(Path(__file__).with_name("audit_hlt_base64_driver.tcl"))],
                        input=lines, encoding="ascii", capture_output=True, check=True)
actual = result.stdout.splitlines()
expected = [oracle(value) for value in cases]
assert len(actual) == len(expected), (len(actual), len(expected), result.stderr)
for idx, (a, b) in enumerate(zip(actual, expected)):
    if a != b:
        raise AssertionError((idx, repr(cases[idx]), a, b))
print(f"Independent Python/Tcl HLT base64: {len(cases)} exact outcomes; "
      f"{sum(t.startswith('OK:') for t in actual)} canonical/wrapped accepted, "
      f"{sum(t == 'ERR' for t in actual)} rejected.")
