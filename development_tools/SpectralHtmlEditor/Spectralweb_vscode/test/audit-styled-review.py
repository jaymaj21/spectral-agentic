"""Independent exact styled three-way host/DOM-data, context and guarded export oracle.
Synthetic disposable files only; no browser, network or active input markup.
"""
from pathlib import Path
import argparse
import base64
import hashlib
import json
import subprocess
from lxml import etree, html

ROOT = Path(__file__).resolve().parent.parent
NS = "http://www.w3.org/2000/svg"
def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()
def escaped(s):
    return s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")
def carrier(source,cards):
    # Independent expected exact source, frame and annotation order:
    # first card after line one, second at editor end.
    a,b=map(escaped,source.split("\n"))
    fragment=a+cards[0]+"<br>"+b+cards[1]
    metadata=json.dumps({"format":"spectralweb-vscode-html","version":1,"sourceFileName":"example.js","plainText":source},ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
    return '<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+fragment+'\n</div><script id="spectralweb-metadata" type="application/json">'+metadata+'</script></body></html>'

def assert_card(markup, literal, ident, bold=False, underline=False, italic=False):
    root=etree.fromstring(markup.encode(),etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
    tag=lambda s:f"{{{NS}}}{s}"
    assert root.tag==tag("svg") and root.get("id")==ident
    assert root.get("aria-label")=="Styled explanation" and root.get("contenteditable")=="false"
    assert root.find(tag("desc")).text==literal
    assert [x.text or "" for x in root.findall(tag("text"))]==literal.split("\n")
    for n in root.findall(tag("text")):
        assert n.get("font-weight")==("bold" if bold else "normal")
        assert n.get("text-decoration")==("underline" if underline else "none")
        assert n.get("font-style")==("italic" if italic else "normal")
        assert n.get("white-space")=="pre"
    assert not any(k.lower().startswith("on") or k in ("style","href","class") for n in root.iter() for k in n.attrib)

def projection(raw):
    doc=html.fromstring(raw,parser=html.HTMLParser(no_network=True))
    ed=doc.get_element_by_id("editor")
    out=ed.text or ""
    for child in ed:
        if child.tag=="br":out+="\n"
        else:assert child.tag=="svg"
        out+=child.tail or ""
    assert out.startswith("\n") and out.endswith("\n")
    return out[1:-1]

def audit_page(page,offline=False):
    doc=html.fromstring(page,parser=html.HTMLParser(no_network=True))
    scripts=doc.xpath("//script")
    assert len(scripts)==2 and scripts[0].get("type")=="application/json"
    raw=scripts[0].text
    assert "<" not in raw and "&" not in raw
    d=json.loads(raw)
    csp=doc.xpath('//meta[@http-equiv="Content-Security-Policy"]')[0].get("content")
    for node in (scripts[1],doc.xpath("//style")[0]):
        digest=base64.b64encode(hashlib.sha256(node.text.encode()).digest()).decode()
        assert "sha256-"+digest in csp
    assert "default-src 'none'" in csp and "connect-src 'none'" in csp
    assert not doc.xpath("//script[@src]|//iframe|//*[@onload]|//*[@onerror]")
    if offline:
        assert d["webview"]["session"]=="illustrative-no-live-host" and d["approvalTemplate"] is None
        assert all(d["webview"]["branches"][s]["sourceName"]=="Synthetic "+s+" source" for s in ("base","left","right"))
    return d

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--offline",type=Path,help="Optional path for static synthetic demonstration HTML; no live host.")
    args=parser.parse_args()
    d=json.loads(subprocess.check_output(["node",str(ROOT/"test/styled-review-audit-host.cjs")],cwd=ROOT))
    assert d["original"]==d["after"]
    assert d["source"]==["threshold=10;\nreturn Math.max(value - threshold, 0);","threshold=12;\nreturn Math.max(value - threshold, 0);","threshold=15;\nreturn Math.max(value - threshold, 1);"]
    expected="threshold=12;\nreturn Math.max(value - threshold, 1);"
    for i in range(3):
        x,y=d["markup"][i]
        assert_card(x,d["literal"][i],"threshold-expl",bold=i==1,underline=i==1)
        assert_card(y,d["tailText"][i],"independent-expl",italic=i==2)
        assert d["original"][2*i]==d["source"][i]
        assert d["original"][2*i+1]==carrier(d["source"][i],[x,y])
        assert projection(d["original"][2*i+1])==d["source"][i]
    assert d["outputSource"]==expected and d["outputHtml"]==carrier(expected,d["markup"][2])
    assert projection(d["outputHtml"])==expected
    final=d["verified"];assert final["complete"]["sourceSha256"]==sha(expected)
    assert final["complete"]["companionSha256"]==sha(d["outputHtml"])
    group=d["competing"]["richGroups"][0]
    assert group["recordId"]=="threshold-expl"
    for i,side in enumerate(("base","left","right")):
        record=group["alternatives"][side]
        assert record["rawHash"]==sha(d["markup"][i][0])
        assert record["styledExplanation"]["text"]==d["literal"][i]
        assert record["styledExplanation"]["style"]["bold"]==(i==1)
    for i,ident in enumerate(("threshold-expl","independent-expl")):
        record=next(x for x in final["outputAnnotationProvenance"]["records"] if x["id"]==ident)
        assert record["payloadSha256"]==sha(d["markup"][2][i])
        assert record["origin"]["side"]=="right"
        assert record["styledExplanation"]["text"]==[d["literal"][2],d["tailText"][2]][i]
        context=next(x for x in final["annotationContext"]["branches"]["right"]["records"] if x["id"]==ident)
        assert context["status"]=="context-changed" and context["payloadUnchanged"]
        assert "threshold=15;" in context["before"]["preview"] and "threshold=12;" in context["after"]["preview"]
    assert final["outputAnnotationProvenance"]["records"][0]["origin"]["rule"]=="explicit-rich-choice"
    receipt=d["receipt"]
    assert receipt["approval"]["approved"] is True
    assert receipt["approval"]["sourceSha256"]==sha(expected)
    assert receipt["approval"]["companionSha256"]==sha(d["outputHtml"])
    assert receipt["annotationProvenanceSha256"]==final["outputAnnotationProvenance"]["evidenceSha256"]
    native=audit_page(d["page"]);offline=audit_page(d["offline"],True)
    assert native["complete"]==offline["complete"]==final["complete"]
    assert native["outputAnnotationProvenance"]==offline["outputAnnotationProvenance"]
    assert native["complete"]["companion"]==d["outputHtml"]
    print("Independent styled three-way audit: exact chosen source and entire companion bytes, 6 unchanged inputs, 6 original styled SVG payloads, both selected right-origin cards, changed raw source context, exact guarded export/receipt, native/illustrative inert CSP hashes.")
    if args.offline:
        args.offline.write_text(d["offline"],encoding="utf8")
        print("Wrote static synthetic styled merge demonstration.")

if __name__=="__main__":
    main()
