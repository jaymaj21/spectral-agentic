"""Independent literal/geometry/security verification, never render or execute input."""
from pathlib import Path
import itertools
import json
import random
import subprocess
from lxml import etree, html

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent.parent / "kdtree.js"
COMPANION = ROOT.parent.parent / "kdtree.js.html"
ORIGINAL = SRC.read_bytes(), COMPANION.read_bytes()
NS = "http://www.w3.org/2000/svg"
TAG = lambda s: f"{{{NS}}}{s}"
JS = r"""
const fs=require('fs'),{prepareStyledText}=require('./lib/sipStyledText');
const {validatePreparedTree}=require('./lib/sipStaticSvg');
const {previewStaticRichBatch}=require('./lib/sipStaticSvgPreview');
const {extractEditorInnerHtml}=require('./lib/spectralwebCore');
const q=JSON.parse(fs.readFileSync(0,'utf8'));
if(q.payloads){
  process.stdout.write(JSON.stringify(q.payloads.map(p=>{
    try{const answer=prepareStyledText(p,p.id);
      if(validatePreparedTree(answer.tree,answer.id)!==answer.markup)throw Error('invalid typed tree');
      return {ok:true,markup:answer.markup};
    }catch(e){return {ok:false,code:e.code};}
  })));
}else{
  const fragment=extractEditorInnerHtml(q.full);
  process.stdout.write(JSON.stringify({fragment,...previewStaticRichBatch(q.source,fragment,q.items)}));
}
"""
def node(q):
    return json.loads(subprocess.check_output(["node","-e",JS], cwd=ROOT, input=json.dumps(q).encode()))

def payload(i,text,style=None):
    p={"kind":"styled-text","id":f"audit-expl-{i}","text":text}
    if style is not None:p["style"]=style
    return p

def parse(markup):
    return etree.fromstring(markup.encode(),parser=etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))

def contrast(a,b):
    def lum(c):
        rgb=[int(c[i:i+2],16)/255 for i in (1,3,5)]
        x=[v/12.92 if v<=0.04045 else ((v+0.055)/1.055)**2.4 for v in rgb]
        return sum(v*w for v,w in zip(x,(.2126,.7152,.0722)))
    low,high=sorted([lum(a),lum(b)])
    return (high+.05)/(low+.05)

def verify(p,markup):
    root=parse(markup)
    assert root.tag==TAG("svg") and root.get("id")==p["id"]
    assert root.get("role")=="img" and root.get("contenteditable")=="false"
    assert root.get("aria-label")=="Styled explanation"
    assert root.find(TAG("desc")).text==p["text"]
    lines=p["text"].split("\n")
    assert [x.tag for x in root]==[TAG("title"),TAG("desc"),TAG("rect")]+[TAG("text")]*len(lines)
    assert root.find(TAG("title")).text=="Styled explanation"
    rendered=root.findall(TAG("text"))
    assert [x.text or "" for x in rendered]==lines
    width,height=int(root.get("width")),int(root.get("height"))
    assert 128<=width<=4096 and 0<height<=4096
    assert root.get("viewBox")==f"0 0 {width} {height}"
    assert int(root.find(TAG("rect")).get("width"))==width-2
    assert int(root.find(TAG("rect")).get("height"))==height-2
    assert len(rendered)==len(lines)
    style=p.get("style",{})
    fg,bg=style.get("foreground","#222222"),style.get("background","#FFF8D8")
    assert contrast(fg,bg)>=4.5
    assert root.find(TAG("rect")).get("fill")==bg
    for i,(line,n) in enumerate(zip(lines,rendered)):
        assert n.get("x")=="14" and int(n.get("y"))==28+24*i
        assert 0<int(n.get("y"))<height
        assert len(n)==0 and n.get("white-space")=="pre" and n.get("font-size")=="14"
        assert n.get("font-weight")==("bold" if style.get("bold") else "normal")
        assert n.get("font-style")==("italic" if style.get("italic") else "normal")
        assert n.get("text-decoration")==("underline" if style.get("underline") else "none")
        assert n.get("font-family")==("monospace" if style.get("monospace") else "sans-serif")
        assert n.get("fill")==fg
        assert width>=28+sum(16 if ord(c)<128 else 24 for c in line)
    for n in root.iter():
        assert not any(k.startswith("on") or k in {"href","style","class"} or "url(" in v.lower() for k,v in n.attrib.items())
    return root

rnd=random.Random(31796)
alphabet=" abcXYZ0123&<>\"'[]{}日本語λΔéßचম🦉★≤√"
samples=[]
for i,flags in enumerate(itertools.product([False,True],repeat=4)):
    for j in range(16):
        text="  A  & <script> 🦉 λ 日本語  \n\n"+''.join(rnd.choice(alphabet) for _ in range(35))+"  "
        fg,bg=[("#004488","#FFEEDD"),("#FFFFFF","#111111"),("#000000","#FFFFFF"),("#333333","#FFEECC")][j%4]
        style=dict(zip(["bold","italic","underline","monospace"],flags),foreground=fg,background=bg)
        samples.append(payload(i*16+j,text,style))
samples.extend([payload("max","\n".join(["x"*72]*24)),payload("newline","\nA\n"),payload("literal","<script>alert(1)</script> & #url(https://example.invalid)")])
res=node({"payloads":samples})
assert len(res)==len(samples)
for p,r in zip(samples,res):
    assert r["ok"],(p,r)
    verify(p,r["markup"])
print(f"Independent XML literal comparison: {len(samples)} explanations; all typography combinations, exact whitespace, Unicode, inert literal markup and bounded geometry.")

bad=[]
for i,c in enumerate(["\x00","\x1b","\x7f","\u0085","\u00a0","\u200b","\u200d","\u2028","\u2029","\u202e","\u2066","\ufeff","\ud800","\ufffe","\uffff","\r","\t"]):
    bad.append(payload(i,"A"+c+"B"))
for i,style in enumerate([{"style":"font-size:900px"},{"onload":"x"},{"foreground":"url(x)"},{"background":"#123456\n"},{"foreground":"#777777","background":"#777777"},{"bold":"false"},{"monospace":0},{"underline":None},{"font-family":"evil"},{"background":"#fff"}]):
    bad.append(payload(i+100,"Literal",style))
bad.extend([payload("too-wide","X"*73),payload("too-many-lines","\n".join(["X"]*25)),payload("blank","  \n  "),payload("empty","")])
out=node({"payloads":bad})
assert all(not r["ok"] and r["code"] in ["UNSAFE_CONTENT","LIMIT"] for r in out)
print(f"Independent refused input corpus: {len(bad)} unsafe or excessive text/style cases.")

targets=["4.5","12.4","100.10"]
items=[{"target":{"kind":"index","space":"source","index":t,"affinity":"after-rich"},"payload":samples[i]} for i,t in enumerate(targets)]
out=node({"source":ORIGINAL[0].decode(),"full":ORIGINAL[1].decode(),"items":items})
def editor(s):return html.fromstring('<div id="editor">'+s+'</div>',parser=html.HTMLParser(no_network=True))
OMIT=set("svg img picture audio video canvas object embed iframe button".split())
CLASSES=set("cursor cursor-marker line-number note-button image-button-reveal spectral-attachment".split())
BLOCK=set("p div li h1 h2 h3 h4 h5 h6".split())
def project(root):
    text="";positions={}
    def visit(n):
        nonlocal text
        if not isinstance(n.tag,str):return
        tag=n.tag.lower()
        if tag in OMIT or CLASSES.intersection((n.get("class") or "").split()):
            if n.get("id","").startswith("audit-expl-"):
                positions[n.get("id")]=len(text.encode("utf-16-le"))//2
            return
        if tag=="br":text+="\n";return
        text+=n.text or ""
        for c in n:visit(c);text+=c.tail or ""
        if tag in BLOCK:text+="\n"
        elif tag in ("td","th"):text+="\t"
        elif tag=="tr":text=text.rstrip("\t")+"\n"
    text+=root.text or ""
    for c in root:visit(c);text+=c.tail or ""
    return text,positions
before,after=editor(out["fragment"]),editor(out["editorHtml"])
old,_=project(before);new,positions=project(after)
assert old==new
restored=out["editorHtml"]
for item,plan in zip(items,out["plans"]):
    assert positions[plan["id"]]==plan["anchor"]["editorProjectionOffset"]
    verify(item["payload"],plan["markup"])
    restored=restored.replace(plan["markup"],"",1)
assert restored==out["fragment"]
def assets(root):
    return [etree.tostring(n,with_tail=False) for n in root.xpath(".//svg|.//button[contains(concat(' ',normalize-space(@class),' '),' note-button ')]") if not n.get("id","").startswith("audit-expl-")]
assert assets(before)==assets(after) and len(assets(before))==45
assert (SRC.read_bytes(),COMPANION.read_bytes())==ORIGINAL
print("Independent HTML kdtree projection: 3 exact styled anchor positions, 24 original notes and 21 SVGs unchanged; exact original source/companion bytes intact.")
