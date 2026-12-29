"""Validate wire shapes only; no server, eval, sockets or execution of payloads."""
import json,copy
from pathlib import Path
from jsonschema import Draft202012Validator
schema=json.loads(Path("spectral-insert-v1.schema.json").read_text())
Draft202012Validator.check_schema(schema)
v=Draft202012Validator(schema)
examples=json.loads(Path("spectral-insert-v1.examples.json").read_text())
for example in examples:
    for side in ("request","response"):v.validate(example[side])
print(f"{len(examples)*2} request/response example frames passed schema validation.")
note=examples[3]["request"]
save=next(x["request"] for x in examples if x["request"]["op"]=="save")
invalid=[
 {"v":1,"id":"evil","token":"A"*43,"op":"eval","code":"print(1)"},
 dict(note,script="not allowed"),
 dict(note,baseRevision=19),
 dict(note,token="short"),
 dict(note,op="save"), # insertion fields cannot be sent to save
 dict(save,path="C:/other/file.java"),
 dict(save,filename="different.java"),
 dict(save,content="replacement"),
 dict(save,op="saveAs"),
 {k:v for k,v in save.items() if k!="baseRevision"},
 dict(note,items=[]),
 dict(note,items=[dict(note["items"][0],target={"kind":"selector","selector":"body"})]),
 dict(note,items=[dict(note["items"][0],target={"kind":"index","index":"2.3; exec bad","space":"source","affinity":"after-rich"})]),
 dict(note,items=[dict(note["items"][0],target={"kind":"index","index":"end-1c","space":"editor","affinity":"after-rich"})]),
 dict(note,items=[dict(note["items"][0],target={"kind":"index","index":"0.3","space":"source","affinity":"after-rich"})]),
 dict(note,items=[dict(note["items"][0],target={"kind":"index","index":"2.3","affinity":"after-rich"})]),
 dict(note,items=[dict(note["items"][0],payload={"kind":"read-file","path":"/etc/passwd"})]),
 dict(note,items=[dict(note["items"][0],payload={"kind":"note","text":"x","onClick":"exec"})]),
 dict(note,items=[dict(note["items"][0],target={"kind":"source","line":0,"column":-1,"affinity":"after-rich"})]),
 dict(note,items=[dict(note["items"][0],payload={"kind":"media","presentation":"image","asset":{"kind":"inline","mime":"image/png","base64":"%%","sha256":"f"*64},"alt":"x"})]),
]
for i,x in enumerate(invalid):
    assert not v.is_valid(x),f"Invalid shape accepted: {i}"
print(f"{len(invalid)} invalid request shapes rejected.")
print("Unsafe HTML example is intentionally schema-valid: sanitation/authorization checks are separate implementation requirements.")
