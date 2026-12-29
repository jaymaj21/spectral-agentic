"""Independent lxml parse + production clipboard function audit (no GUI)."""
from pathlib import Path
from lxml import html
import json, random, re, subprocess

root = Path(__file__).resolve().parent.parent
OMIT_TAGS = set('svg img picture audio video canvas object embed iframe button'.split())
OMIT_CLASSES = set('cursor cursor-marker line-number note-button image-button-reveal spectral-attachment'.split())
BLOCK = set('p div li h1 h2 h3 h4 h5 h6'.split())

def project_children(node):
    return (node.text or '') + ''.join(project(c) + (c.tail or '') for c in node)

def project(node):
    if not isinstance(node.tag, str):
        return ''
    tag = node.tag.lower()
    if tag in OMIT_TAGS or OMIT_CLASSES.intersection((node.get('class') or '').split()):
        return ''
    if tag == 'br':
        return '\n'
    value = project_children(node)
    if tag in BLOCK:
        return value + '\n'
    if tag == 'tr':
        return value.rstrip('\t') + '\n'
    if tag in ('td', 'th'):
        return value + '\t'
    return value

def tree(node):
    if not isinstance(node.tag, str):
        return {'type': 8}
    children = []
    if node.text:
        children.append({'type': 3, 'text': node.text})
    for c in node:
        children.append(tree(c))
        if c.tail:
            children.append({'type': 3, 'text': c.tail})
    return {'type': 1, 'tag': node.tag.lower(), 'classes': (node.get('class') or '').split(), 'children': children}

def clean(s):
    return re.sub(r'\n{3,}', '\n\n', re.sub(r'[ \t]+\n', '\n',
        re.sub(r'\r\n?', '\n', re.sub('[\u200b-\u200d\ufeff\u00a0]', ' ', s)))).strip()

fixture = html.parse(str(root.parent.parent / 'kdtree.js.html')).xpath("//*[@id='editor']")[0]
source = (root.parent.parent / 'kdtree.js').read_bytes().decode('utf8')
assert len(fixture.xpath('.//button[contains(concat(" ",normalize-space(@class)," ")," note-button ")]')) == 24
assert len(fixture.xpath('.//*[local-name()="svg"]')) == 21
assert clean(project_children(fixture)) == clean(source)
nodes = [fixture]
rng = random.Random(3912)
for i in range(256):
    pieces = []
    for j in range(rng.randrange(1, 16)):
        tag = rng.choice(['b','span','div','p','br','svg','button','audio','video','picture','canvas','i','code','table'])
        if tag == 'br':
            pieces.append('  <br>')
        elif tag == 'table':
            pieces.append('<table><tr><td> x </td><td>🦉</td></tr></table>')
        elif tag in OMIT_TAGS:
            body = '<text>RICH ONLY</text>' if tag == 'svg' else 'RICH ONLY'
            pieces.append(f'<{tag}>{body}</{tag}>')
        else:
            cls = rng.choice(['compiler', 'line-number', 'cursor-marker', 'spectral-attachment', ''])
            body = 'RICH ONLY' if cls in OMIT_CLASSES else '  &lt;é🦉&amp;\t  '
            pieces.append(f'<{tag} class="{cls}">{body}</{tag}>')
    nodes.append(html.fragment_fromstring(''.join(pieces), create_parent='div'))

js = r"""
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('media/editor.js','utf8');
const a=source.indexOf('// BEGIN SHARED SOURCE CLIPBOARD'),b=source.indexOf('// END SHARED SOURCE CLIPBOARD',a);
const c=vm.createContext({Node:{TEXT_NODE:3,ELEMENT_NODE:1}});
vm.runInContext(source.slice(a,b),c);
function materialize(t,parent=null){
 const n={nodeType:t.type,tagName:t.tag?.toUpperCase(),textContent:t.text,parentNode:parent,
  childNodes:[],matches(selector){return selector.split(',').some(x=>{x=x.trim();return x[0]==='.'?t.classes?.includes(x.slice(1)):x===t.tag;});},
  querySelectorAll(selector){return n.childNodes.flatMap(child=>[...(child.nodeType===1&&child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);},
  cloneNode(){return materialize({...t,children:n.childNodes.map(c=>c.tree())});},
  tree(){return {...t,children:n.childNodes.map(c=>c.tree())};},
  remove(){const p=n.parentNode;if(p)p.childNodes.splice(p.childNodes.indexOf(n),1);n.parentNode=null;}
 };
 n.childNodes=(t.children||[]).map(child=>materialize(child,n));return n;
}
const trees=JSON.parse(fs.readFileSync(0,'utf8')),out=[];
for(const t of trees){
 c.root=materialize(t);
 c.range={startContainer:c.root,endContainer:c.root,cloneRange(){return {cloneContents(){return materialize({type:11,children:t.children});}};}};
 const before=c.root.childNodes.length;
 out.push(vm.runInContext('sourceClipboardText(range, root)',c));
 assert.equal(c.root.childNodes.length,before);
}
process.stdout.write(JSON.stringify(out));
"""
actual = json.loads(subprocess.check_output(['node', '-e', js], input=json.dumps([tree(n) for n in nodes]).encode(), cwd=root))
expected = [re.sub(r'\r\n?', '\n', project_children(n)) for n in nodes]
assert actual == expected, next((i for i, (a,b) in enumerate(zip(actual, expected)) if a != b), None)
assert clean(actual[0]) == clean(source)
assert all('RICH ONLY' not in x for x in actual[1:])
print(f'Independent lxml clipboard audit: {len(nodes)} exact DOM projections, real kdtree 24 notes/21 SVGs omitted from plain MIME; normalized projection matches source; no synthetic rich labels leak.')
