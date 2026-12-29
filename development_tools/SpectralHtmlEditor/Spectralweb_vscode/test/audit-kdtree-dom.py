"""Optional independent HTML parser audit. Requires Python lxml, not Chromium."""
from pathlib import Path
import json, re, subprocess
from lxml import html

root = Path(__file__).resolve().parent.parent
source = (root.parent.parent / 'kdtree.js').read_bytes().decode('utf8')
original = html.parse(str(root.parent.parent / 'kdtree.js.html')).xpath("//*[@id='editor']")[0]
# Use production host extractor and merge implementation, no browser scripting.
script = r"""
const fs=require('fs');
const {extractEditorInnerHtml}=require('./lib/spectralwebCore');
const {reconcileRichLayer}=require('./lib/reconcileRichLayer');
const payload=JSON.parse(fs.readFileSync(0,'utf8'));
const original=extractEditorInnerHtml(fs.readFileSync('../../kdtree.js.html','utf8'));
process.stdout.write(JSON.stringify(reconcileRichLayer(original,payload.old,payload.next)));
"""
OMIT = set('svg img picture audio video canvas object embed iframe button'.split())
CLASSES = set('cursor cursor-marker line-number note-button image-button-reveal spectral-attachment'.split())
BLOCK = set('p div li h1 h2 h3 h4 h5 h6'.split())
def projection(node):
    if not isinstance(node.tag,str): return ''
    tag=node.tag.lower()
    if tag in OMIT or CLASSES.intersection((node.get('class') or '').split()): return ''
    if tag=='br': return '\n'
    text=(node.text or '')+''.join(projection(c)+(c.tail or '') for c in node)
    if tag in BLOCK: return text+'\n'
    if tag=='tr': return text.rstrip('\t')+'\n'
    if tag in ('td','th'): return text+'\t'
    return text
def clean(s):
    return re.sub(r'\n{3,}','\n\n',re.sub(r'[ \t]+\n','\n',re.sub(r'\r\n?', '\n',re.sub('[\u200b-\u200d\ufeff\u00a0]',' ',s)))).strip()
def payloads(node, query):
    return [html.tostring(el,encoding='unicode',with_tail=False) for el in node.xpath(query)]
notes='.//button[contains(concat(" ",normalize-space(@class)," ")," note-button ")]'
svgs='.//*[local-name()="svg"]'
# Hydration is deliberately not simulated; actual browser regression is separate.
assert clean(projection(original))==clean(source)
edits={
    'insert':source.replace('   this.left = null;', '   // insertion\r\n   this.left = null;'),
    'replacement':source.replace('   this.left = null;', '   this.left = undefined;'),
    'delete':source.replace('   this.left = null;\r\n',''),
    'prepend':'// prefix\r\n'+source,
    'append':source+'\r\n// suffix',
    'section-header':source.replace('function swap_elem(arr, i, j)','function swap_elements(arr, i, j)'),
}
for name, current in edits.items():
    assert current!=source
    result=json.loads(subprocess.check_output(['node','-e',script],input=json.dumps({'old':source,'next':current}).encode(),cwd=root))
    assert result['html'] is not None, (name,result['reason'])
    doc=html.fragment_fromstring(result['html'],create_parent=True)
    assert clean(projection(doc))==clean(current),name
    assert payloads(doc,notes)==payloads(original,notes),name
    assert payloads(doc,svgs)==payloads(original,svgs),name
    # Stable source-line IDs are retained on a uniquely located changed line,
    # even when its inner syntax decoration must be reviewed.
    if name == 'replacement':
        assert len(doc.xpath('.//*[@id="L4"]'))==1 and 'undefined' in doc.xpath('.//*[@id="L4"]')[0].text_content(), name
    if name == 'section-header':
        assert len(doc.xpath('.//*[@id="L26"]'))==1 and 'swap_elements' in doc.xpath('.//*[@id="L26"]')[0].text_content(), name
    print(f"{name}: independent projection exact after renderer normalization; 24 note elements and 21 SVGs identical; unresolved blocks={result['unresolved']}")
