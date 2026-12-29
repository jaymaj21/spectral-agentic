"""Independent XML/HTML parse audit of offline typed SVG diagrams.
No browser execution, network access, external entities or input writes.
"""
from pathlib import Path
import json
import random
import re
import subprocess
from lxml import etree, html

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent.parent / 'kdtree.js'
COMPANION = ROOT.parent.parent / 'kdtree.js.html'
original = SRC.read_bytes(), COMPANION.read_bytes()
NS = 'http://www.w3.org/2000/svg'
NODE = r"""
const fs=require('fs'),{prepareStaticSvg,validatePreparedTree}=require('./lib/sipStaticSvg');
const {previewStaticRichBatch}=require('./lib/sipStaticSvgPreview');
const {extractEditorInnerHtml}=require('./lib/spectralwebCore');
const q=JSON.parse(fs.readFileSync(0,'utf8'));
if(q.payloads){
 const out=q.payloads.map(p=>{try{const v=prepareStaticSvg(p,p.id);if(validatePreparedTree(v.tree,p.id)!==v.markup)throw Error('tree proof mismatch');return {ok:true,...v}}catch(e){return {ok:false,code:e.code}}});
 process.stdout.write(JSON.stringify(out));
}else{
 const fragment=extractEditorInnerHtml(q.full);
 process.stdout.write(JSON.stringify({fragment,...previewStaticRichBatch(q.source,fragment,q.items)}));
}
"""
def node(q):
    return json.loads(subprocess.check_output(['node','-e',NODE],cwd=ROOT,input=json.dumps(q).encode()))
def payload(svg,i,alt='A & B <literal> 🦉'):
    return {'kind':'svg','svg':svg,'alt':alt,'id':f'audit-diagram-{i}'}
def parse_xml(markup):
    return etree.fromstring(markup.encode(),etree.XMLParser(resolve_entities=False,no_network=True,load_dtd=False))
def verify_tree(n,t,root=False):
    assert n.tag==f'{{{NS}}}'+t['tag']
    attrs=dict(t['attrs'])
    if root:
        assert attrs.pop('xmlns')==NS and n.nsmap[None]==NS
    assert dict(n.attrib)==attrs
    i=0; pending=''
    marker=None
    for child in t['children']:
        if isinstance(child,str):
            pending+=child
        else:
            assert (n.text if marker is None else marker.tail or '') == pending or (not pending and (n.text if marker is None else marker.tail) is None)
            verify_tree(n[i],child)
            marker=n[i];i+=1;pending=''
    assert len(n)==i
    assert (n.text if marker is None else marker.tail or '') == pending or (not pending and (n.text if marker is None else marker.tail) is None)
    assert not any(k.lower().startswith('on') or k in ('style','href','class') for k in n.attrib)
    assert not any('url(' in v.lower() for v in n.attrib.values())

rnd=random.Random(7323)
safe=[]
for i in range(256):
    x,y=rnd.randrange(-100,100),rnd.randrange(0,100)
    r=rnd.randrange(1,50)
    color=f'#{rnd.randrange(0x1000000):06x}'
    svg=f'<svg viewBox="-100 -100 200 200"><g transform="translate({x},{y})"><circle cx="0" cy="0" r="{r}" fill="{color}"/><path d="M0 0 L{r} {r}" stroke="black"/><text x="2" y="3">case {i} &amp; &#x1F989;<tspan font-weight="bold"> &lt;x&gt;</tspan></text></g></svg>'
    safe.append(payload(svg,i))
answers=node({'payloads':safe})
for i,(p,a) in enumerate(zip(safe,answers)):
    assert a['ok'],(i,a)
    root=parse_xml(a['markup'])
    verify_tree(root,a['tree'],True)
    assert root.get('id')==p['id'] and root.get('aria-label')==p['alt']
    assert root.find(f'.//{{{NS}}}text').text==f'case {i} & 🦉'
    assert root.get('contenteditable')=='false'
print(f'Independent XML typed-tree and literal label audit: {len(safe)} deterministic static SVG diagrams.')

# Exercise adversarial forms generated independently from JS unit tests.
bad=[]
for i,tag in enumerate(['script','foreignObject','iframe','image','use','a','animate','set','filter','feImage','pattern','style','object','audio','video']):
    bad.append(payload(f'<svg viewBox="0 0 1 1"><{tag} href="https://example.invalid/resource"/></svg>',i))
for i,attr in enumerate(['onload','onbegin','href','xlink:href','style','class','id','xmlns:xlink','xml:base','filter','fill','stroke','clip-path','mask']):
    bad.append(payload(f'<svg viewBox="0 0 1 1"><rect {attr}="url(https://example.invalid/x)"/></svg>',i+100))
for i,entity in enumerate(['&external;','&#x0;','&#xDFFF;','&#1114112;','&amp','&#x80;']):
    bad.append(payload(f'<svg viewBox="0 0 1 1"><text>{entity}</text></svg>',i+200))
answers=node({'payloads':bad})
assert all(not a['ok'] and a['code']=='UNSAFE_CONTENT' for a in answers)
print(f'Independent hostile SVG corpus refused: {len(bad)} cases.')

targets=['4.5','12.4','100.10']
items=[{'target':{'kind':'index','space':'source','index':idx,'affinity':'after-rich'},
    'payload':safe[i]} for i,idx in enumerate(targets)]
q={'source':original[0].decode(),'full':original[1].decode(),'items':items}
out=node(q)
def editor(fragment):
    return html.fromstring('<div id="editor">'+fragment+'</div>',parser=html.HTMLParser(no_network=True))
OMIT=set('svg img picture audio video canvas object embed iframe button'.split())
CLASSES=set('cursor cursor-marker line-number note-button image-button-reveal spectral-attachment'.split())
BLOCK=set('p div li h1 h2 h3 h4 h5 h6'.split())
def projection(root):
    text=''
    positions={}
    def visit(n):
        nonlocal text
        if not isinstance(n.tag,str):return
        tag=n.tag.lower()
        if tag in OMIT or CLASSES.intersection((n.get('class') or '').split()):
            if n.get('id','').startswith('audit-diagram-'):
                positions[n.get('id')]=len(text.encode('utf-16-le'))//2
            return
        if tag=='br':text+='\n';return
        text+=n.text or ''
        for c in n:visit(c);text+=c.tail or ''
        if tag in BLOCK:text+='\n'
        elif tag in ('td','th'):text+='\t'
        elif tag=='tr':text=text.rstrip('\t')+'\n'
    text+=root.text or ''
    for c in root:visit(c);text+=c.tail or ''
    return text,positions
before=editor(out['fragment']);after=editor(out['editorHtml'])
a_raw,_=projection(before);b_raw,positions=projection(after)
assert a_raw==b_raw
restored=out['editorHtml']
for plan in out['plans']:
    restored=restored.replace(plan['markup'],'',1)
    assert positions[plan['id']]==plan['anchor']['editorProjectionOffset']
    verify_tree(parse_xml(plan['markup']),plan['tree'],True)
assert restored==out['fragment']
def original_assets(root):
    return [etree.tostring(n,with_tail=False) for n in root.xpath('.//svg|.//button[contains(concat(" ",normalize-space(@class)," ")," note-button ")]') if not n.get('id','').startswith('audit-diagram-')]
assert original_assets(before)==original_assets(after)
assert len(before.xpath('.//svg'))==21
assert len(before.xpath('.//button[contains(concat(" ",normalize-space(@class)," ")," note-button ")]'))==24
assert (SRC.read_bytes(),COMPANION.read_bytes())==original
print('Independent lxml kdtree audit: three exact SVG positions, raw source projection unchanged; 24 notes and 21 original SVGs retained exactly; source/companion inputs unchanged.')
