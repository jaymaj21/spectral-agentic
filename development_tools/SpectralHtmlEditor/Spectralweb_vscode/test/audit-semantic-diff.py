"""Independent lxml oracle for actual rich companion source/annotation separation."""
from pathlib import Path
from collections import Counter
import json, re, tempfile, subprocess, base64, hashlib
from lxml import html
root=Path(__file__).resolve().parent.parent
source=root.parent.parent/'kdtree.js'
companion=root.parent.parent/'kdtree.js.html'
cli=root/'spectral-diff.cjs'
parser=html.HTMLParser(no_network=True)
OMIT=set('svg img picture audio video canvas object embed iframe button'.split())
CLASSES=set('cursor cursor-marker line-number note-button image-button-reveal spectral-attachment'.split())
BLOCK=set('p div li h1 h2 h3 h4 h5 h6'.split())
def p(n):
    if not isinstance(n.tag,str):return ''
    if n.tag in OMIT or CLASSES.intersection((n.get('class') or '').split()):return ''
    if n.tag=='br':return '\n'
    text=(n.text or '')+''.join(p(c)+(c.tail or '') for c in n)
    if n.tag in BLOCK:return text+'\n'
    if n.tag=='tr':return text.rstrip('\t')+'\n'
    if n.tag in ('td','th'):return text+'\t'
    return text
def clean(s):
    return re.sub(r'\n{3,}','\n\n',re.sub(r'[ \t]+\n','\n',re.sub(r'\r\n?', '\n',re.sub('[\u200b-\u200d\ufeff\u00a0]',' ',s)))).strip()
def parse(txt):return html.fromstring(txt,parser=parser).xpath("//*[@id='editor']")[0]
def inventory(n):
    return (n.xpath('.//button[contains(concat(" ", normalize-space(@class), " "), " note-button ")]'), n.xpath('.//*[local-name()="svg"]'))
def digest(n):return hashlib.sha256(html.tostring(n,encoding='utf8',with_tail=False)).hexdigest()
a=companion.read_bytes().decode('utf8')
b=re.sub(r'(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+',lambda m:m[1]+base64.b64encode(b'Independent review note').decode(),a,count=1)
b=re.sub(r'(<svg\b[^>]*id="kd-banner"[^>]*width=")940',lambda m:m[1]+'941',b,count=1)
A,B=parse(a),parse(b)
assert clean(p(A))==clean(p(B))==clean(source.read_bytes().decode())
notesA,svgA=inventory(A);notesB,svgB=inventory(B)
assert len(notesA)==len(notesB)==24 and len(svgA)==len(svgB)==21
assert sum(digest(x)!=digest(y) for x,y in zip(notesA,notesB))==1
assert sum(digest(x)!=digest(y) for x,y in zip(svgA,svgB))==1
with tempfile.TemporaryDirectory(prefix='spectral-diff-audit-') as d:
    variant=Path(d)/'variant.html'
    variant.write_bytes(b.encode())
    result=json.loads(subprocess.check_output(['node',str(cli),str(companion),str(variant),'--left-source',str(source),'--right-source',str(source),'--json']))
    assert result['source']['changed'] is False and result['source']['mode']=='supplied-source-file-bytes'
    assert result['projectionsVerified']
    assert result['left']['counts']['note']==24 and result['right']['counts']['svg']==21
    assert Counter((x['kind'],x['type']) for x in result['rich']['changes'])==Counter({('note','modified'):1,('svg','modified'):1})
    assert result['rich']['ambiguous']==[]
    print('Independent lxml audit: projection exact; 24 notes, 21 SVGs; one note and one SVG changed, source bytes unchanged.')
    print(subprocess.check_output(['node',str(cli),str(companion),str(variant),'--left-source',str(source),'--right-source',str(source)],text=True))
    # Native two-way panel: compare the same rich changes plus two
    # actual independent source edits, no ancestor. The production
    # command has separate VM tests; here drive its actual host helper
    # on disposable four-file inputs and inspect generated HTML.
    s=source.read_bytes().decode('utf8')
    new=s.replace('this.left = null;','this.left = true;',1).replace('result.nearestNode = root;','result.nearestNode = node;',1)
    assert new!=s
    new_html=b.replace('.left = <span style="color:#614395">null</span>','.left = <span style="color:#614395">true</span>',1).replace('result.nearestNode = root;','result.nearestNode = node;',1)
    pat=r'(<script\s+id=["\']spectralweb-metadata["\']\s+type=["\']application/json["\']\s*>)([\s\S]*?)(</script>)'
    def meta(m):
        x=json.loads(m[2]);x['plainText']=new
        return m[1]+json.dumps(x,indent=2,ensure_ascii=False).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')+m[3]
    new_html=re.sub(pat,meta,new_html,count=1)
    assert clean(p(parse(new_html)))==clean(new)
    newer_source=Path(d)/'newer.js';newer_source.write_bytes(new.encode());variant.write_bytes(new_html.encode())
    paths=[source,companion,newer_source,variant];before=[x.read_bytes() for x in paths]
    driver=r"""
const path=require('node:path');
const {openDiffReviewPanel}=require('./lib/vscodeVisualDiff');
const args=process.argv.slice(1),uri=p=>({scheme:'file',authority:'',fsPath:path.resolve(p)});
let panel;
const api={workspace:{isTrusted:true,textDocuments:[]},ViewColumn:{Beside:-2},window:{
createWebviewPanel(_t,_n,_c,options){if(options.localResourceRoots.length||options.enableCommandUris!==false)throw Error('unexpected capabilities');
return panel={webview:{html:'',onDidReceiveMessage(){return {dispose(){}};}},onDidDispose(){return {dispose(){}};},dispose(){}};}
}};
openDiffReviewPanel(api,{subscriptions:[]},{left:{source:uri(args[0]),html:uri(args[1])},right:{source:uri(args[2]),html:uri(args[3])}});
process.stdout.write(panel.webview.html);
"""
    page=subprocess.check_output(['node','-e',driver,*map(str,paths)],cwd=root).decode('utf8')
    doc=html.fromstring(page,parser=parser);scripts=doc.xpath('//script')
    assert len(scripts)==2 and not doc.xpath('//img|//svg|//iframe|//object|//embed|//audio|//video')
    D=json.loads(scripts[0].text);assert D['format']=='spectral-visual-diff-v1' and D['diagnostics']['classificationVerified']
    assert D['source']['status']=='changed' and D['source']['omitted']==0
    raw=s.encode('utf-16-le');out=b'';pos=0
    for hunk in D['source']['hunks']:
        a0,b0=2*hunk['start'],2*hunk['end']
        assert raw[a0:b0].decode('utf-16-le')==hunk['before']['preview']
        out+=raw[pos:a0]+hunk['after']['preview'].encode('utf-16-le');pos=b0
    assert (out+raw[pos:]).decode('utf-16-le')==new
    changed=[x for x in D['rich']['changes'] if x['type']=='modified']
    assert Counter(x['kind'] for x in changed)==Counter({'note':1,'svg':1})
    assert D['rawContext']['summary']['changedContext']>0
    import runpy
    png_oracle=runpy.run_path(str(root/'test'/'audit-review-png.py'))['audit_preview']
    for side,src,rich in [('left',s,a),('right',new,new_html)]:
        branch=D['branches'][side]
        assert branch['sourceSha256']==hashlib.sha256(src.encode()).hexdigest()
        assert branch['companionSha256']==hashlib.sha256(rich.encode()).hexdigest()
        assert branch['diagramThumbnails']==11 and branch['rasterThumbnails']==1
        img_record=next(x for x in branch['richItems'] if x['id']=='kd-field')
        original=html.fromstring(rich,parser=parser).xpath('//*[@id="kd-field"]')[0]
        assert png_oracle(original.get('src'),img_record['rasterThumbnail'],img_record['rawHash'])==1056*648
    csp=doc.xpath('//meta[@http-equiv="Content-Security-Policy"]')[0].get('content')
    assert "img-src data:" in csp and "connect-src 'none'" in csp
    for content in [scripts[1].text,doc.xpath('//style')[0].text]:
        assert 'sha256-'+base64.b64encode(hashlib.sha256(content.encode()).digest()).decode() in csp
    assert [x.read_bytes() for x in paths]==before
    print('Independent actual two-way VS Code panel audit: exact source hunk replay; two intentional annotation changes; raw context evidence; 22 safe static diagrams and two independently decoded canonical PNGs; strict CSP, unchanged originals.')
