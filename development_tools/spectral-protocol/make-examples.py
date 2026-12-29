import json,base64,hashlib
from pathlib import Path
A="A"*43  # Placeholder, never a real authorization token.
doc="d_kdtree_01"; rev="r_104"
def request(id,op,**args): return {"v":1,"id":id,"token":A,"op":op,**args}
def response(req,result):return {"v":1,"id":req["id"],"op":req["op"],"ok":True,"result":result}
def error(req,code,message,**extra):
    return {"v":1,"id":req["id"],"op":req["op"],"ok":False,"error":{"code":code,"message":message,"retryable":False,**extra}}
def insert(id,items,revision=rev):return request(id,"insert",doc=doc,baseRevision=revision,items=items)
def item(target,payload):return {"target":target,"payload":payload}
def source(line,column):return {"kind":"source","line":line,"column":column,"affinity":"after-rich"}
def note(text,id):return {"kind":"note","text":text,"id":id}
def result(req,revision,sourceBytesAdded,richItemsAdded,ids):
    return response(req,{"doc":doc,"revision":revision,"applied":len(req["items"]),"sourceBytesAdded":sourceBytesAdded,
        "richItemsAdded":richItemsAdded,"insertedIds":ids,"saveRequested":False,"sourceChanged":bool(sourceBytesAdded)})
hello=request("hello-1","hello")
helloR=response(hello,{"doc":doc,"revision":rev,"name":"kdtree.js",
  "grants":["rich.insert","source.insert","source.read","anchors.read","asset.stage","document.save"],
  "payloadKinds":["source","note","styled-text","rich-html","svg","media","link"],
  "positionKinds":["source","source-byte","editor-edge","element","point","rich-text","index"],
  "indexSpaces":["source","editor"],
  "limits":{"frameBytes":1048576,"assetBytes":67108864,"sessionAssetBytes":134217728}})
inspect=request("inspect-1","inspect",doc=doc,view="anchors",limit=50)
inspectR=response(inspect,{"doc":doc,"revision":rev,"view":"anchors","anchors":[
 {"handle":"p_caret_104","kind":"caret"},
 {"handle":"p_part_end_104","kind":"element","elementId":"kd-partition","at":"after","preview":"Partition diagram"},
 {"handle":"p_label_104","kind":"rich-text","elementId":"kd-points","at":"text-offset","offset":5,"textNode":"node_kd_label_104","length":42}]})
sourceInspect=request("inspect-2","inspect",doc=doc,view="source",limit=20)
sourceR=response(sourceInspect,{"doc":doc,"revision":rev,"view":"source","startLine":1,"startColumn":0,"startByte":0,"text":"class node {\r\n constructor(coords) {\r\n","encoding":"utf-8","indexUnit":"unicode-scalar","nextCursor":"cursor_1_104"})
r1=insert("insert-note",[item(source(12,4),note("The invariant: points stay on their designated side of the split.","ai-invariant"))])
r1R=result(r1,"r_105",0,1,["ai-invariant"])
r2=insert("insert-diagrams",[
 item({"kind":"element","id":"kd-partition","at":"after"},{"kind":"svg","svg":'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 24"><path d="M 0 12 H 100" stroke="#222222"/><circle cx="50" cy="12" r="4" fill="#00aaff"/></svg>',"alt":"A partition line and pivot","id":"ai-pivot"}),
 item({"kind":"editor-edge","at":"end"},{"kind":"rich-html","html":"<section><h3>Review checklist</h3><ul><li>Check the split invariant.</li><li>Check the base case.</li></ul></section>","id":"ai-review"})],"r_105")
r2R=result(r2,"r_106",0,2,["ai-pivot","ai-review"])
text="const pivot = 5;\n"
code=insert("insert-code",[item(source(17,0),{"kind":"source","text":text,"eol":"document",
   "decorations":[{"from":0,"to":5,"style":{"bold":True,"foreground":"#4455AA"}}],
   "enrichments":[{"at":16,"content":note("An illustrative pivot value, not executable by the command server.","pivot-note")} ]})],"r_106")
codeR=result(code,"r_107",len(text.replace("\n","\r\n").encode()),1,["pivot-note"])
# Small staged attachment for a complete framing/asset example. The same API
# transfers large media in bounded chunks; bytes are inert.
data=b"review notes\n"; sha=hashlib.sha256(data).hexdigest()
begin=request("asset-1","asset.begin",doc=doc,mime="text/plain",bytes=len(data),sha256=sha)
beginR=response(begin,{"handle":"asset_q12","nextOffset":0,"expiresInSeconds":600})
chunk=request("asset-2","asset.chunk",doc=doc,handle="asset_q12",offset=0,base64=base64.b64encode(data).decode())
chunkR=response(chunk,{"handle":"asset_q12","nextOffset":len(data)})
seal=request("asset-3","asset.seal",doc=doc,handle="asset_q12")
sealR=response(seal,{"handle":"asset_q12","bytes":len(data),"sha256":sha,"mime":"text/plain"})
attach=insert("insert-asset",[item({"kind":"editor-edge","at":"end"},{"kind":"media","presentation":"attachment","asset":{"kind":"staged","handle":"asset_q12"},"alt":"Review notes","filename":"review.txt","id":"ai-attachment"})],"r_107")
attachR=result(attach,"r_108",0,1,["ai-attachment"])
stale=insert("stale-1",[item({"kind":"point","handle":"p_caret_104"},note("A stale request.","stale-note"))],rev)
staleR=error(stale,"STALE_REVISION","The document changed; inspect current positions before retrying.",currentRevision="r_108")
# Schema-valid but semantically unsafe. Protocol implementation must reject
# before mutation. This illustrates separation of syntax and safety checks.
unsafe=insert("unsafe-1",[item({"kind":"editor-edge","at":"end"},{"kind":"rich-html","html":"<p onclick=\"alert(1)\">unsafe</p>"})],"r_108")
unsafeR=error(unsafe,"UNSAFE_CONTENT","HTML event attributes are not permitted.",itemIndex=0)
# Insert rich data at a server-issued interior text-node boundary, with
# current revision handle instead of an arbitrary selector.
pointInspect=request("inspect-3","inspect",doc=doc,view="anchors",limit=50)
pointInspectR=response(pointInspect,{"doc":doc,"revision":"r_108","view":"anchors","anchors":[
    {"handle":"handle_label_108","kind":"rich-text","elementId":"ai-review","textNode":"node_review_text_108","length":24}]})
interior=insert("insert-interior",[item({"kind":"rich-text","node":"node_review_text_108","offset":5},
    {"kind":"styled-text","text":" [check] ","style":{"bold":True,"background":"#FFFFCC"},"id":"check-label"})],"r_108")
interiorR=result(interior,"r_109",0,1,["check-label"])
inlineData=b"literal inert attachment bytes"
inline=insert("insert-inline",[item({"kind":"source-byte","offset":42,"affinity":"before-rich"},
    {"kind":"media","presentation":"attachment","asset":{"kind":"inline","mime":"text/plain","base64":base64.b64encode(inlineData).decode(),"sha256":hashlib.sha256(inlineData).hexdigest()},
    "filename":"excerpt.txt","alt":"Excerpt","id":"inline-excerpt"})],"r_109")
inlineR=result(inline,"r_110",0,1,["inline-excerpt"])
# Scope-limited normal Save, never Save As or caller paths.
save=request("save-1","save",doc=doc,baseRevision="r_110")
saveR=response(save,{"doc":doc,"revision":"r_110","savedRevision":"r_110","name":"kdtree.js",
    "source":"saved","rich":"saved","status":"saved"})
already=request("save-2","save",doc=doc,baseRevision="r_110")
alreadyR=response(already,{"doc":doc,"revision":"r_110","savedRevision":"r_110","name":"kdtree.js",
    "source":"already-current","rich":"already-current","status":"already-saved"})
staleSave=request("save-stale","save",doc=doc,baseRevision="r_104")
staleSaveR=error(staleSave,"STALE_REVISION","Document revision changed; no save was attempted.",currentRevision="r_110")
partial=request("save-partial","save",doc=doc,baseRevision="r_111")
partialR=error(partial,"SAVE_PARTIAL","Source persistence confirmed, but the rich companion could not be confirmed.",
    currentRevision="r_111",saveState={"source":"confirmed","rich":"unconfirmed","recoveryAvailable":True})
unconfirmed=request("save-unconfirmed","save",doc=doc,baseRevision="r_112")
unconfirmedR=error(unconfirmed,"SAVE_UNCONFIRMED","Source save was not confirmed; companion write not attempted.",
    currentRevision="r_112",saveState={"source":"unconfirmed","rich":"not-attempted","recoveryAvailable":True})
indexInspect=request("inspect-index","inspect",doc=doc,view="editor-index",limit=20)
indexInspectR=response(indexInspect,{"doc":doc,"revision":"r_112","view":"editor-index","startLine":1,"startColumn":0,
    "text":"class node {\n constructor(coords) {\n","indexUnit":"unicode-scalar","nextCursor":"edit_index_cursor_112"})
indexed=insert("insert-index",[
    item({"kind":"index","index":"2.3","space":"source","affinity":"after-rich"},note("An indexed insertion.","idx-note")),
    item({"kind":"index","index":"2.end","space":"editor","affinity":"before-rich"},{"kind":"styled-text","text":" explanation","id":"idx-end-line"}),
    item({"kind":"index","index":"end","space":"editor","affinity":"after-rich"},{"kind":"styled-text","text":"End of walkthrough","id":"idx-end"})
],"r_112")
indexedR=result(indexed,"r_113",0,3,["idx-note","idx-end-line","idx-end"])
# Separate implemented proposal-only handshake: no remote insertion occurred.
proposalHello=request("source-proposal-hello","hello")
proposalHelloR=response(proposalHello,{"doc":doc,"revision":rev,"name":"kdtree.js","grants":["source.propose"],"payloadKinds":["source"],"positionKinds":["index","source","source-byte"],"indexSpaces":["source"],"limits":{"frameBytes":1048576,"assetBytes":0,"sessionAssetBytes":0}})
proposalItems=[item({"kind":"index","index":"4.3","space":"source","affinity":"after-rich"},{"kind":"source","text":"/* review */ ","eol":"verbatim"})]
proposal=request("source-proposal-1","source.propose",doc=doc,baseRevision=rev,items=proposalItems)
proposalR=response(proposal,{"doc":doc,"revision":rev,"proposalId":"p_local_104","status":"pending-local-review","itemCount":1,
    "itemsSha256":hashlib.sha256(json.dumps(proposalItems,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest(),
    "candidateSourceSha256":"f"*64,"proposedSourceBytesAdded":len(proposalItems[0]["payload"]["text"].encode()),"mappingMode":"unique-normalized-origin","expiresInSeconds":300,
    "sourceChanged":False,"applied":False,"saveRequested":False})
pairs=[(hello,helloR),(inspect,inspectR),(sourceInspect,sourceR),(r1,r1R),(r2,r2R),(code,codeR),(begin,beginR),(chunk,chunkR),(seal,sealR),(attach,attachR),(stale,staleR),(unsafe,unsafeR),(pointInspect,pointInspectR),(interior,interiorR),(inline,inlineR),(save,saveR),(already,alreadyR),(staleSave,staleSaveR),(partial,partialR),(unconfirmed,unconfirmedR),(indexInspect,indexInspectR),(indexed,indexedR),(proposalHello,proposalHelloR),(proposal,proposalR)]
Path("spectral-insert-v1.examples.json").write_text(json.dumps([{"request":a,"response":b} for a,b in pairs],indent=2,ensure_ascii=False)+"\n")
