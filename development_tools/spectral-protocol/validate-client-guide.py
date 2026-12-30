"""Offline shape validation of the AI guide's templates; never call a listener."""
from pathlib import Path
import re,json
from jsonschema import Draft202012Validator
schema=json.loads(Path("spectral-insert-v1.schema.json").read_text())
v=Draft202012Validator(schema)
doc=Path("Spectral-AI-Command-Client-Guide.md").read_text()
count=0
local_count=0
for block in re.findall(r'```json\n(.*?)\n```',doc,re.S):
    obj=json.loads(block)
    if isinstance(obj,list):
        # A local read-only proposal uses only literal insertion items,
        # not a remote request or credential. Validate the shared items
        # through the existing closed insert request schema.
        assert obj and all(isinstance(x,dict) and x.get("payload",{}).get("kind")=="source" for x in obj)
        v.validate({"v":1,"id":"local-preview-example","token":"A"*43,"op":"insert","doc":"example","baseRevision":"example","items":obj})
        local_count+=1
        continue
    if obj.get("v")!=1:continue
    if "ok" not in obj:
        assert "token" not in obj,"Client examples must not embed a token"
        obj["token"]="A"*43
    else:
        assert "token" not in obj
    v.validate(obj)
    count+=1
print(count,"complete AI-client guide frames validated after placeholder token injection.")

print(local_count,"local literal-source preview example arrays validated.")


quick=Path("Spectral-AI-Quickstart.md").read_text()
quick_frames=[]
for block in re.findall(r"```json\n(.*?)\n```",quick,re.S):
    obj=json.loads(block)
    assert obj.get("v")==1 and "token" not in obj and "ok" not in obj
    quick_frames.append(obj["op"])
    v.validate({**obj,"token":"A"*43})
assert quick_frames==["hello","insert","save"],"Quickstart contains only the narrow intended requests"
print(len(quick_frames),"AI quickstart request frames validated after placeholder token injection.")
