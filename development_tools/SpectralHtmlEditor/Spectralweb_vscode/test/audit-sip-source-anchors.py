"""Independent coordinate and lxml placement audit; no DOM execution or writes."""
from pathlib import Path
import base64
import hashlib
import json
import random
import re
import subprocess
from lxml import html

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent.parent / 'kdtree.js'
COMPANION = ROOT.parent.parent / 'kdtree.js.html'
source = SRC.read_bytes().decode('utf8')
full = COMPANION.read_bytes().decode('utf8')
before_bytes = (SRC.read_bytes(), COMPANION.read_bytes())
script = r"""
const fs=require('fs');
const {extractEditorInnerHtml}=require('./lib/spectralwebCore');
const {previewSourceNoteBatch,exactCoordinates}=require('./lib/sipSourceAnchors');
const p=JSON.parse(fs.readFileSync(0,'utf8'));
if(p.coordinates) {
  const output=p.coordinates.map(c=>{const map=exactCoordinates(c.source);return c.indexes.map(index=>map.resolve({kind:'index',index,space:'source',affinity:'after-rich'}));});
  process.stdout.write(JSON.stringify(output));
}else{
  const fragment=p.fragment===undefined?extractEditorInnerHtml(p.full):p.fragment;
  process.stdout.write(JSON.stringify({fragment,...previewSourceNoteBatch(p.source,fragment,p.items)}));
}
"""
def node(payload):
    return json.loads(subprocess.check_output(['node','-e',script],cwd=ROOT,input=json.dumps(payload).encode('utf8')))
def utf16(s):return len(s.encode('utf-16-le'))//2
def line_coordinates(s, spec):
    lines=re.split(r'\r\n|\r|\n',s)
    separators=re.findall(r'\r\n|\r|\n',s)
    if spec=='end':
        row=len(lines);col=len(lines[-1])
    else:
        row,off=spec.split('.');row=int(row)
        col=len(lines[row-1]) if off=='end' else int(off)
    prefix=''.join(lines[i]+separators[i] for i in range(row-1))+lines[row-1][:col]
    return dict(line=row,column=col,utf16Offset=utf16(prefix),byteOffset=len(prefix.encode('utf8')))
rnd=random.Random(19237)
cases=[];expected=[]
for i in range(200):
    lines=[''.join(rnd.choice('aβé\t 🦉e\u0301\u200b') for _ in range(rnd.randrange(12))) for _ in range(rnd.randrange(1,7))]
    text=lines[0]
    for line in lines[1:]:text+=rnd.choice(['\n','\r','\r\n'])+line
    actual=re.split(r'\r\n|\r|\n',text)
    indexes=[f'{i+1}.{j}' for i,ln in enumerate(actual) for j in range(len(ln)+1)]+['end']
    cases.append(dict(source=text,indexes=indexes))
    expected.append([line_coordinates(text,k) for k in indexes])
actual=node(dict(coordinates=cases))
count=0
for answers,truth in zip(actual,expected):
    for answer,coordinate in zip(answers,truth):
        assert all(answer[k]==v for k,v in coordinate.items()),(answer,coordinate)
        count+=1
print(f'Independent Python scalar/UTF-8/UTF-16/line coordinate audit: {count} exact boundaries.')

OMIT=set('svg img picture audio video canvas object embed iframe button'.split())
CLASSES=set('cursor cursor-marker line-number note-button image-button-reveal spectral-attachment'.split())
BLOCK=set('p div li h1 h2 h3 h4 h5 h6'.split())
def project(root):
    # Independent lxml tree walk, record positions in the raw projection
    # before skipping inserted note elements. Ignore the artificial root.
    out=''
    positions={}
    def visit(n):
        nonlocal out
        if not isinstance(n.tag,str):return
        tag=n.tag.lower()
        if tag in OMIT or CLASSES.intersection((n.get('class') or '').split()):
            if n.get('id','').startswith('audit-note-'):
                positions[n.get('id')]=utf16(out)
            return
        if tag=='br':
            out+='\n';return
        out+=n.text or ''
        for c in n:
            visit(c);out+=c.tail or ''
        if tag in BLOCK:out+='\n'
        elif tag in ('td','th'):out+='\t'
        elif tag=='tr':out=out.rstrip('\t')+'\n'
    out+=root.text or ''
    for child in root:
        visit(child);out+=child.tail or ''
    return out,positions
def clean(s):
    return re.sub(r'\n{3,}','\n\n',re.sub(r'[ \t]+\n','\n',re.sub(r'\r\n?', '\n',re.sub('[\u200b-\u200d\ufeff\u00a0]',' ',s)))).strip()
def items(targets):
    return [dict(target=dict(kind='index',index=idx,space='source',affinity=aff),
        payload=dict(kind='note',id=f'audit-note-{i}',text=f'Explanation {i}: 🦉 <script>literal</script>'))
        for i,(idx,aff) in enumerate(targets)]
def audit(payload,targets):
    payload['items']=items(targets)
    result=node(payload)
    parser=html.HTMLParser(no_network=True)
    # Parse in the actual editor-div context. lxml fragment_fromstring
    # discards whitespace preceding the first element in some fragments,
    # whereas an HTML div's text node (as in the saved document) retains it.
    def editor(fragment):
        document=html.fromstring('<html><body><div id="sip-audit-root">'+fragment+'</div></body></html>',parser=parser)
        return document.xpath('//*[@id="sip-audit-root"]')[0]
    a=editor(result['fragment'])
    b=editor(result['editorHtml'])
    raw_before,_=project(a);raw_after,positions=project(b)
    assert raw_before==raw_after
    assert clean(raw_after)==clean(payload['source'])
    assert len(positions)==len(targets)
    carrier=result['editorHtml']
    for plan,(idx,affinity) in zip(result['plans'],targets):
        coord=line_coordinates(payload['source'],idx)
        assert all(plan['anchor'][k]==v for k,v in coord.items())
        assert positions[plan['id']]==plan['anchor']['editorProjectionOffset'],(plan,positions[plan['id']])
        el=b.xpath(f'.//*[@id="{plan["id"]}"]')
        assert len(el)==1
        assert base64.b64decode(el[0].get('data-message')).decode()==payload['items'][plan['ordinal']]['payload']['text']
        assert el[0].tag=='button' and el[0].text=='N'
        assert carrier.count(plan['markup'])==1
        carrier=carrier.replace(plan['markup'],'',1)
    assert carrier==result['fragment']
    query='.//button[not(starts-with(@id,"audit-note-"))] | .//*[local-name()="svg"]'
    nodes=lambda n:[html.tostring(c,encoding='utf8',with_tail=False) for c in n.xpath(query)]
    assert nodes(a)==nodes(b)
    return a,b,positions,result

targets=[('4.5','after-rich'),('4.end','before-rich'),('12.4','after-rich'),('100.10','before-rich'),('100.end','after-rich')]
a,b,p,r=audit(dict(source=source,full=full),targets)
assert len(a.xpath('.//button'))==24
assert len(a.xpath('.//*[local-name()="svg"]'))==21
assert len(b.xpath('.//button'))==29
print('Independent lxml kdtree audit: five exact source anchors, raw projection unchanged, every original note and SVG retained, exact carrier reconstruction.')

s='a < 🦉 & β'
fragment='<span>a &lt; &#x1f989; &amp; β</span>'
audit(dict(source=s,fragment=fragment),[('1.3','before-rich'),('1.5','after-rich')])
rich='<button id="old" class="note-button">N</button><svg id="diagram"><text>hi</text></svg>'
fragment='<span>ab</span>'+rich+'<span>cd</span>'
a,b,p,r=audit(dict(source='abcd',fragment=fragment),[('1.2','before-rich'),('1.2','after-rich')])
order=[child.get('id') for child in b if child.get('id')]
assert order==['audit-note-0','old','diagram','audit-note-1'],order
assert p['audit-note-0']==p['audit-note-1']==2
assert (SRC.read_bytes(),COMPANION.read_bytes())==before_bytes
s='  α\t  \r\n\r\n x  '
fragment='  α\t  <br><br> x  '
_,_,_,r=audit(dict(source=s,fragment=fragment),[('1.1','after-rich'),('1.end','before-rich'),('end','after-rich')])
assert all(p['anchor']['mappingMode']=='exact-raw-eol' for p in r['plans'])
print('Independent lxml entity/astral, rich-affinity and exact raw whitespace audits: exact same projection offsets, preserved atomic sibling order and unchanged input files.')
