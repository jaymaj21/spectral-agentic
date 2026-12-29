from pathlib import Path
import json
from jsonschema import Draft202012Validator

def obj(props, required=None):
    return {"type":"object","additionalProperties":False,"properties":props,"required":list(props) if required is None else required}
def arr(items, minitems=0,maxitems=128):
    return {"type":"array","items":items,"minItems":minitems,"maxItems":maxitems}
def st(maxlen=65536,minlen=0,pattern=None):
    v={"type":"string","minLength":minlen,"maxLength":maxlen}
    if pattern:v["pattern"]=pattern
    return v
def enum(*values):return {"enum":list(values)}
def const(x):return {"const":x}
def integer(lo=0,hi=2**31-1):return {"type":"integer","minimum":lo,"maximum":hi}
def ref(s):return {"$ref":"#/$defs/"+s}
def one(*vals):return {"oneOf":list(vals)}
opaque=st(128,1,r'^[A-Za-z0-9_-]+$')
token=st(43,43,r'^[A-Za-z0-9_-]{43}$')
what=st(128,1,r'^[A-Za-z][A-Za-z0-9_.:-]*$')
element_id=st(256,1)
hexsha=st(64,64,r'^[0-9a-f]{64}$')
base64data=st(524288,1,r'^[A-Za-z0-9+/]*={0,2}$')
color=st(7,7,r'^#[0-9A-Fa-f]{6}$')
style=obj({"bold":{"type":"boolean"},"italic":{"type":"boolean"},"underline":{"type":"boolean"},
           "foreground":color,"background":color,"monospace":{"type":"boolean"}},[])
grammar={}
grammar["style"]=style
grammar["textPosition"]=obj({"kind":const("source"),"line":integer(1),"column":integer(),"affinity":enum("before-rich","after-rich")})
grammar["bytePosition"]=obj({"kind":const("source-byte"),"offset":integer(),"affinity":enum("before-rich","after-rich")})
grammar["documentEdge"]=obj({"kind":const("editor-edge"),"at":enum("start","end")})
grammar["elementPosition"]=obj({"kind":const("element"),"id":element_id,"at":enum("before","after","inside-start","inside-end")})
grammar["pointPosition"]=obj({"kind":const("point"),"handle":opaque})
grammar["richTextPosition"]=obj({"kind":const("rich-text"),"node":opaque,"offset":integer()})
grammar["indexPosition"]=obj({"kind":const("index"),"index":st(32,1,r'^(?:[1-9][0-9]*\.(?:[0-9]+|end)|end)$'),
    "space":enum("source","editor"),"affinity":enum("before-rich","after-rich")})
grammar["target"]=one(*[ref(x) for x in ["textPosition","bytePosition","documentEdge","elementPosition","pointPosition","richTextPosition","indexPosition"]])
grammar["asset"]=one(obj({"kind":const("inline"),"mime":st(128,1),"base64":base64data,"sha256":hexsha}),obj({"kind":const("staged"),"handle":opaque}))
grammar["note"]=obj({"kind":const("note"),"text":st(65536,1),"label":st(128,1),"id":what},["kind","text"])
grammar["styledText"]=obj({"kind":const("styled-text"),"text":st(131072,1),"style":ref("style"),"id":what},["kind","text"])
grammar["richHtml"]=obj({"kind":const("rich-html"),"html":st(262144,1),"id":what},["kind","html"])
grammar["svg"]=obj({"kind":const("svg"),"svg":st(262144,1),"alt":st(1024),"id":what},["kind","svg","alt"])
grammar["media"]=obj({"kind":const("media"),"presentation":enum("image","audio","video","attachment"),
                      "asset":ref("asset"),"alt":st(1024),"filename":st(255,1),"id":what},["kind","presentation","asset","alt"])
grammar["link"]=obj({"kind":const("link"),"label":st(8192,1),"target":one(
                            obj({"kind":const("https"),"url":st(4096,1,r'^https://')}),
                            obj({"kind":const("editor-id"),"id":element_id})),"id":what},["kind","label","target"])
grammar["richPayload"]=one(*[ref(x) for x in ["note","styledText","richHtml","svg","media","link"]])
grammar["decoration"]=obj({"from":integer(),"to":integer(),"style":ref("style")})
grammar["enrichment"]=obj({"at":integer(),"content":ref("richPayload")})
grammar["sourcePayload"]=obj({"kind":const("source"),"text":st(262144,1),"eol":enum("verbatim","document"),
                             "decorations":arr(ref("decoration"),0,256),"enrichments":arr(ref("enrichment"),0,128)},["kind","text","eol"])
grammar["item"]=obj({"target":ref("target"),"payload":one(ref("sourcePayload"),ref("richPayload"))})
common={"v":const(1),"id":opaque,"token":token}
def request(op,args=None,req=None):
    args=args or {};p={**common,"op":const(op),**args}
    return obj(p, list(common)+["op"]+(list(args) if req is None else req))
grammar["hello"]=request("hello")
grammar["inspect"]=request("inspect",{"doc":opaque,"view":enum("source","anchors","editor-index"),"cursor":opaque,"limit":integer(1,400)},["doc","view"])
grammar["insert"]=request("insert",{"doc":opaque,"baseRevision":opaque,"items":arr(ref("item"),1,128)})
grammar["save"]=request("save",{"doc":opaque,"baseRevision":opaque})
grammar["assetBegin"]=request("asset.begin",{"doc":opaque,"mime":st(128,1),"bytes":integer(1,67108864),"sha256":hexsha})
grammar["assetChunk"]=request("asset.chunk",{"doc":opaque,"handle":opaque,"offset":integer(0,67108863),"base64":base64data})
grammar["assetSeal"]=request("asset.seal",{"doc":opaque,"handle":opaque})
# Source proposals stage literal source-only data for explicit local review;
# this is a separate operation, never a successful insert or Save receipt.
grammar["proposalIndexPosition"]=obj({"kind":const("index"),"index":grammar["indexPosition"]["properties"]["index"],"space":const("source"),"affinity":enum("before-rich","after-rich")})
grammar["proposalSourceItem"]=obj({"target":one(ref("textPosition"),ref("bytePosition"),ref("proposalIndexPosition")),
    "payload":obj({"kind":const("source"),"text":st(4096,1),"eol":enum("verbatim","document")})})
grammar["sourcePropose"]=request("source.propose",{"doc":opaque,"baseRevision":opaque,"items":arr(ref("proposalSourceItem"),1,16)})
grammar["request"]=one(*[ref(x) for x in ["hello","inspect","insert","save","assetBegin","assetChunk","assetSeal","sourcePropose"]])
# Results are strict per operation. No arbitrary result script/string.
grammar["helloResult"]=obj({"doc":opaque,"revision":opaque,"name":st(255,1),
  "grants":arr(enum("rich.insert","source.insert","source.read","anchors.read","asset.stage","document.save","source.propose"),1,6),
  "payloadKinds":arr(enum("source","note","styled-text","rich-html","svg","media","link"),1,7),
  "positionKinds":arr(enum("source","source-byte","editor-edge","element","point","rich-text","index"),1,7),
  "indexSpaces":arr(enum("source","editor"),0,2),
  "limits":obj({"frameBytes":integer(1,1048576),"assetBytes":integer(0,67108864),"sessionAssetBytes":integer(0,134217728)})})
grammar["anchor"]=obj({"handle":opaque,"kind":enum("caret","selection-start","selection-end","element","rich-text","source"),
                      "elementId":element_id,"preview":st(256),"at":enum("before","after","inside-start","inside-end","text-offset"),
                      "offset":integer(),"textNode":opaque,"length":integer()},["handle","kind"])
grammar["inspectSource"]=obj({"doc":opaque,"revision":opaque,"view":const("source"),"startLine":integer(1),"startColumn":integer(),"startByte":integer(),
    "text":st(262144),"nextCursor":opaque,"encoding":const("utf-8"),"indexUnit":const("unicode-scalar")},["doc","revision","view","startLine","startColumn","startByte","text","encoding","indexUnit"])
grammar["inspectEditorIndex"]=obj({"doc":opaque,"revision":opaque,"view":const("editor-index"),"startLine":integer(1),
    "startColumn":integer(),"text":st(262144),"nextCursor":opaque,"indexUnit":const("unicode-scalar")},
    ["doc","revision","view","startLine","startColumn","text","indexUnit"])
grammar["inspectAnchors"]=obj({"doc":opaque,"revision":opaque,"view":const("anchors"),"anchors":arr(ref("anchor"),0,400),
    "nextCursor":opaque},["doc","revision","view","anchors"])
grammar["insertResult"]=obj({"doc":opaque,"revision":opaque,"applied":integer(1,128),"sourceBytesAdded":integer(),
    "richItemsAdded":integer(),"insertedIds":arr(what,0,2048),"saveRequested":const(False),"sourceChanged":{"type":"boolean"}})
grammar["saveResult"]=obj({"doc":opaque,"revision":opaque,"savedRevision":opaque,"name":st(255,1),
    "source":enum("saved","already-current","not-applicable"),"rich":enum("saved","already-current","not-applicable"),
    "status":enum("saved","already-saved")})
grammar["saveState"]=obj({"source":enum("confirmed","not-attempted","unconfirmed","not-applicable"),
    "rich":enum("confirmed","not-attempted","unconfirmed","not-applicable"),"recoveryAvailable":{"type":"boolean"}})
grammar["assetBeginResult"]=obj({"handle":opaque,"nextOffset":const(0),"expiresInSeconds":integer(1,3600)})
grammar["assetChunkResult"]=obj({"handle":opaque,"nextOffset":integer(1,67108864)})
grammar["assetSealResult"]=obj({"handle":opaque,"bytes":integer(1,67108864),"sha256":hexsha,"mime":st(128,1)})
grammar["sourceProposeResult"]=obj({"doc":opaque,"revision":opaque,"proposalId":opaque,"status":const("pending-local-review"),
    "itemCount":integer(1,16),"itemsSha256":hexsha,"candidateSourceSha256":hexsha,"proposedSourceBytesAdded":integer(1,4096),
    "mappingMode":enum("exact-raw-eol","unique-normalized-origin"),"expiresInSeconds":integer(1,600),
    "sourceChanged":const(False),"applied":const(False),"saveRequested":const(False)})
def success(op, result):return obj({"v":const(1),"id":opaque,"op":const(op),"ok":const(True),"result":result})
grammar["success"]=one(success("hello",ref("helloResult")),success("inspect",one(ref("inspectSource"),ref("inspectAnchors"),ref("inspectEditorIndex"))),
 success("insert",ref("insertResult")),success("save",ref("saveResult")),success("asset.begin",ref("assetBeginResult")),success("asset.chunk",ref("assetChunkResult")),success("asset.seal",ref("assetSealResult")),success("source.propose",ref("sourceProposeResult")))
codes=("BAD_JSON","BAD_VERSION","BAD_REQUEST","UNAUTHORIZED","FORBIDDEN","UNKNOWN_DOC","STALE_REVISION","BAD_TARGET","UNMAPPABLE_TARGET",
       "UNSUPPORTED_CONTENT","UNSAFE_CONTENT","BAD_ASSET","ID_CONFLICT","LIMIT","BUSY","SOURCE_CONFLICT","SESSION_EXPIRED","SAVE_REQUIRES_USER","SAVE_UNCONFIRMED","SAVE_PARTIAL","STATE_UNCERTAIN","INTERNAL")
grammar["error"]=obj({"v":const(1),"id":one(opaque,{"type":"null"}),"op":one(st(64,1),{"type":"null"}),"ok":const(False),
  "error":obj({"code":enum(*codes),"message":st(2048,1),"currentRevision":opaque,"itemIndex":integer(0,127),"saveState":ref("saveState"),"retryable":{"type":"boolean"}},
               ["code","message","retryable"])})
grammar["response"]=one(ref("success"),ref("error"))
schema={"$schema":"https://json-schema.org/draft/2020-12/schema","title":"Spectral Insertion Protocol v1 (revision 3, source proposal)","description":"Strict request/response syntax; semantic, authorization, content safety and resource checks are additional.","$defs":grammar,"oneOf":[ref("request"),ref("response")]}
Draft202012Validator.check_schema(schema)
Path("spectral-insert-v1.schema.json").write_text(json.dumps(schema,indent=2,ensure_ascii=False)+"\n")
print("Schema structurally valid")
