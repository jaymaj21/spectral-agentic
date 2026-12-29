"""Independent shape parity against Python Draft 2020-12 validator.
No listeners or evaluation. Mutates published fixtures' nested values,
compares both implementations on ordinary canonical JSON shapes.
Strict UTF-8, duplicate keys, lexical integer and scalar checks exceed
the schema and are independently tested in the Node regression suite.
"""
import copy
import json
import os
import subprocess
from pathlib import Path
from jsonschema import Draft202012Validator

HERE = Path(__file__).resolve().parent
SCHEMA = json.loads((HERE / "../lib/sip-v1.schema.json").read_text())
EXAMPLES = json.loads((HERE / "fixtures/sip-v1.examples.json").read_text())
# Validate each direction, not just the combined request/response schema.
validators = {
    side: Draft202012Validator({"$schema": SCHEMA["$schema"],
        "$defs": SCHEMA["$defs"], "$ref": "#/$defs/" + side})
    for side in ("request", "response")
}

def objects(value, path=()):
    if isinstance(value, dict):
        yield path, value
        for key, child in value.items():
            yield from objects(child, path + (key,))
    elif isinstance(value, list):
        for i, child in enumerate(value):
            yield from objects(child, path + (i,))

def at(value, path):
    for key in path:
        value = value[key]
    return value

cases = []
for example in EXAMPLES:
    for side in ("request", "response"):
        original = example[side]
        cases.append((side, original))
        for path, obj in objects(original):
            mutated = copy.deepcopy(original)
            at(mutated, path)["__unexpected__"] = True
            cases.append((side, mutated))
            for key in obj:
                mutated = copy.deepcopy(original)
                del at(mutated, path)[key]
                cases.append((side, mutated))
                for replacement in (None, True, {}, [], "", -1, 2147483648, "not_a_matching_value!"):
                    mutated = copy.deepcopy(original)
                    at(mutated, path)[key] = replacement
                    cases.append((side, mutated))

# Python's schema validator distinguishes booleans from integers; JS
# must do so as well. Compare independent expected results without
# embedding any untrusted content in a JS command string.
script = """
const fs=require('node:fs');
const {parseRequest,isResponse}=require('./lib/sipProtocol');
const cases=JSON.parse(fs.readFileSync(0,'utf8'));
const result=cases.map(([side,obj])=>{
  try { return side==='request'?Boolean(parseRequest(Buffer.from(JSON.stringify(obj)))):isResponse(obj); }
  catch(e) { return false; }
});
process.stdout.write(JSON.stringify(result));
"""
result = subprocess.run(["node", "-e", script], cwd=HERE.parent,
    input=json.dumps(cases), text=True, check=True, capture_output=True, timeout=60)
actual = json.loads(result.stdout)
assert len(actual) == len(cases)
expected = [validators[side].is_valid(obj) for side, obj in cases]
for i, (a, e) in enumerate(zip(actual, expected)):
    assert a == e, f"Shape divergence {i}: JS={a}, Python={e}: {cases[i]}"
# The actual Tcl reader uses the same published schema file but its
# parser/matcher is an independent typed Tcl implementation. Feed hex
# records to the test driver, compare to the independent expected shape,
# not merely the Node reader.
driver = HERE.parent.parent.parent / "JMWrap" / "test_sip_protocol_driver.tcl"
records = "".join(f"{side} {json.dumps(obj, ensure_ascii=True).encode().hex()}\n"
                  for side, obj in cases)
tcl = subprocess.run([os.environ.get("TCLSH", "tclsh"), str(driver)],
    input=records, text=True, check=True, capture_output=True, timeout=90)
tcl_lines = tcl.stdout.splitlines()
assert len(tcl_lines) == len(cases), tcl.stderr
for i, (line, e) in enumerate(zip(tcl_lines, expected)):
    assert line.startswith(("OK ", "ERR ")), line
    assert line.startswith("OK ") == e, f"Tcl/Python shape divergence {i}: {line}, expected={e}: {cases[i]}"
print(f"Independent SIP/1 schema audit: {len(cases)} request/response shapes agree (Python/Node/Tcl); "
      f"{sum(expected)} accepted, {len(expected)-sum(expected)} rejected.")
