"""Independent lxml audit of the production CLI on the shipped walkthrough."""
from pathlib import Path
import base64, hashlib, json, re, subprocess, tempfile
from lxml import html
root = Path(__file__).resolve().parent.parent
source = root.parent.parent / 'kdtree.js'
companion = root.parent.parent / 'kdtree.js.html'
base = source.read_bytes().decode('utf8')
original = companion.read_bytes().decode('utf8')
current = base.replace('   this.left = null;', '   this.left = undefined;')
assert current != base
script = r"""
const fs=require('fs');
const {extractEditorInnerHtml}=require('./lib/spectralwebCore');
const {reconcileRichLayer}=require('./lib/reconcileRichLayer');
const p=JSON.parse(fs.readFileSync(0,'utf8'));
const r=reconcileRichLayer(extractEditorInnerHtml(p.html),p.base,p.current);
process.stdout.write(JSON.stringify(r));
"""
carrier = json.loads(subprocess.check_output(
    ['node','-e',script],cwd=root,input=json.dumps(dict(html=original,base=base,current=current)).encode()))['html']
assert carrier is not None
payload = base64.b64encode(b'Independent merge-preview explanation').decode()
regex = r'(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+'
donor = re.sub(regex,lambda m:m[1]+payload,original,count=1)
assert donor != original
metadata = json.dumps(dict(format='spectralweb-vscode-html',version=1,plainText=current)).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
carrier_html = '<html><body><div id="editor" data-source-file="test">\n'+carrier+'\n</div><script id="spectralweb-metadata" type="application/json">'+metadata+'</script></body></html>'
OMIT=set('svg img picture audio video canvas object embed iframe button'.split())
CLASSES=set('cursor cursor-marker line-number note-button image-button-reveal spectral-attachment'.split())
BLOCK=set('p div li h1 h2 h3 h4 h5 h6'.split())
def projection(n):
    if not isinstance(n.tag,str):return ''
    if n.tag in OMIT or CLASSES.intersection((n.get('class') or '').split()):return ''
    if n.tag=='br':return '\n'
    text=(n.text or '')+''.join(projection(c)+(c.tail or '') for c in n)
    if n.tag in BLOCK:return text+'\n'
    if n.tag=='tr':return text.rstrip('\t')+'\n'
    if n.tag in ('td','th'):return text+'\t'
    return text
def clean(s):
    return re.sub(r'\n{3,}','\n\n',re.sub(r'[ \t]+\n','\n',re.sub(r'\r\n?','\n',re.sub('[\u200b-\u200d\ufeff\u00a0]',' ',s)))).strip()
def nodes(n,query):
    return [html.tostring(x,encoding='utf8',with_tail=False) for x in n.xpath(query)]
notes='.//button[contains(concat(" ",normalize-space(@class)," ")," note-button ")]'
svgs='.//*[local-name()="svg"]'
with tempfile.TemporaryDirectory(prefix='spectral-merge-audit-') as d:
    paths=[Path(d)/p for p in ['left.html','right.html','left.js']]
    for p,s in zip(paths,[carrier_html,donor,current]):p.write_bytes(s.encode())
    inputs=[companion,paths[0],paths[1],source,paths[2]]
    before=[p.read_bytes() for p in inputs]
    c=['node',str(root/'spectral-merge-preview.cjs'),str(companion),str(paths[0]),str(paths[1]),
       '--base-source',str(source),'--left-source',str(paths[2]),'--right-source',str(source),'--json']
    result=json.loads(subprocess.check_output(c))
    assert result['status']=='verified-preview' and result['carrier']=='left'
    fragment=result['editorFragment']
    assert fragment==re.sub(regex,lambda m:m[1]+payload,carrier,count=1)
    assert result['sourceSha256']==hashlib.sha256(current.encode()).hexdigest()
    assert result['editorSha256']==hashlib.sha256(fragment.encode()).hexdigest()
    assert [p.read_bytes() for p in inputs]==before
    A=html.fragment_fromstring(carrier,create_parent=True,parser=html.HTMLParser(no_network=True))
    P=html.fragment_fromstring(fragment,create_parent=True,parser=html.HTMLParser(no_network=True))
    assert clean(projection(P))==clean(current)
    old_notes,new_notes=nodes(A,notes),nodes(P,notes)
    assert len(old_notes)==len(new_notes)==24
    assert sum(x!=y for x,y in zip(old_notes,new_notes))==1
    assert len(nodes(P,svgs))==21 and nodes(A,svgs)==nodes(P,svgs)
    assert len(P.xpath('.//*[@id="L4"]'))==1 and 'undefined' in P.xpath('.//*[@id="L4"]')[0].text_content()
    print('Independent lxml merge audit: exact new source projection; 24 notes (1 changed), 21 SVGs identical, L4 retained, exact carrier bytes outside selected note; inputs unchanged.')
    # A new, explicitly identified note on the unchanged L100 anchor
    # must survive independent changes to code at L4.
    marker='result.nearestNode = root;</span><br>'
    new_note='<button class="note-button" id="new-kdtree-review-note" data-message="'+base64.b64encode(b'Explain when nearest node changes.').decode()+'">N</button>'
    replacement='result.nearestNode = root;'+new_note+'</span><br>'
    addition=original.replace(marker,replacement,1)
    assert addition!=original
    paths[1].write_bytes(addition.encode())
    before=[p.read_bytes() for p in inputs]
    result=json.loads(subprocess.check_output(c))
    assert result['status']=='verified-preview' and result['proof']['inserted']==1
    fragment=result['editorFragment']
    assert fragment==carrier.replace(marker,replacement,1)
    P=html.fragment_fromstring(fragment,create_parent=True,parser=html.HTMLParser(no_network=True))
    assert clean(projection(P))==clean(current)
    assert len(nodes(P,notes))==25
    assert [html.tostring(x,encoding='utf8',with_tail=False) for x in P.xpath(notes) if x.get('id')!='new-kdtree-review-note']==old_notes
    assert nodes(P,svgs)==nodes(A,svgs)
    assert len(P.xpath('.//*[@id="L100"]//*[@id="new-kdtree-review-note"]'))==1
    assert [p.read_bytes() for p in inputs]==before
    print('Independent lxml insertion audit: new stable note under L100, 24 original notes and 21 SVGs byte-equivalent as parsed, exact source projection and other carrier bytes; inputs unchanged.')
    # The two branches now have distinct literal source edits. A fresh
    # independent HTML parse verifies the composed source and payloads.
    left_source=base.replace('this.left = null;','this.left = true;',1)
    right_source=base.replace('result.nearestNode = root;','result.nearestNode = node;',1)
    composed=left_source.replace('result.nearestNode = root;','result.nearestNode = node;',1)
    left_html=original.replace('.left = <span style="color:#614395">null</span>','.left = <span style="color:#614395">true</span>',1)
    right_html=re.sub(regex,lambda m:m[1]+payload,original.replace('result.nearestNode = root;','result.nearestNode = node;',1),count=1)
    # Rewrite only declared source metadata for the two real fixtures.
    def metadata_html(doc,src):
        pattern=r'(<script\s+id=["\']spectralweb-metadata["\']\s+type=["\']application/json["\']\s*>)[\s\S]*?(</script>)'
        m=json.dumps(dict(format='spectralweb-vscode-html',version=1,plainText=src)).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
        return re.sub(pattern,lambda x:x[1]+m+x[2],doc,count=1)
    right_path=Path(d)/'right.js'
    for p,s in [(paths[0],metadata_html(left_html,left_source)),(paths[1],metadata_html(right_html,right_source)),(paths[2],left_source),(right_path,right_source)]:
        p.write_bytes(s.encode())
    inputs2=[companion,paths[0],paths[1],source,paths[2],right_path]
    before=[p.read_bytes() for p in inputs2]
    result=json.loads(subprocess.check_output(c[:-2]+[str(right_path),'--json']))
    assert result['status']=='verified-preview' and result['proof']['literalSourceRebaseReversible']
    assert result['sourceCandidate']==composed
    assert result['sourceSha256']==hashlib.sha256(composed.encode()).hexdigest()
    P=html.fragment_fromstring(result['editorFragment'],create_parent=True,parser=html.HTMLParser(no_network=True))
    O=html.fromstring(original,parser=html.HTMLParser(no_network=True)).xpath("//*[@id='editor']")[0]
    assert clean(projection(P))==clean(composed)
    assert len(nodes(P,notes))==len(nodes(O,notes))==24
    assert sum(x!=y for x,y in zip(nodes(P,notes),nodes(O,notes)))==1
    assert nodes(P,svgs)==nodes(O,svgs)
    assert len(P.xpath('.//*[@id="L4"]'))==1 and 'true' in P.xpath('.//*[@id="L4"]')[0].text_content()
    assert len(P.xpath('.//*[@id="L100"]'))==1 and 'node' in P.xpath('.//*[@id="L100"]')[0].text_content()
    assert [p.read_bytes() for p in inputs2]==before
    print('Independent lxml dual-source audit: L4 and L100 source edits composed, 24 notes (1 changed), 21 SVGs identical, exact source candidate, inputs unchanged.')
    # Verify complete companion output via the separate CLI. Preserve the
    # native writer's pretty metadata layout; only plainText differs.
    def native_metadata(doc,src):
        pattern=r'(<script\s+id=["\']spectralweb-metadata["\']\s+type=["\']application/json["\']\s*>)([\s\S]*?)(</script>)'
        def rewrite(m):
            data=json.loads(m[2]);data['plainText']=src
            return m[1]+json.dumps(data,indent=2,ensure_ascii=False).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')+m[3]
        return re.sub(pattern,rewrite,doc,count=1)
    paths[0].write_bytes(native_metadata(left_html,left_source).encode())
    paths[1].write_bytes(native_metadata(right_html,right_source).encode())
    before=[p.read_bytes() for p in inputs2]
    full_c=c[:-2]+[str(right_path),'--json']
    full_c[1]=str(root/'spectral-merge-companion.cjs')
    result=json.loads(subprocess.check_output(full_c))
    assert result['status']=='verified-companion-preview'
    assert result['sourceCandidate']==composed
    output=result['companionHtml']
    expected=native_metadata(re.sub(regex,lambda m:m[1]+payload,left_html.replace('result.nearestNode = root;','result.nearestNode = node;',1),count=1),composed)
    assert output==expected
    P=html.fromstring(output,parser=html.HTMLParser(no_network=True))
    editor=P.xpath("//*[@id='editor']")[0]
    metadata=json.loads(P.xpath("//*[@id='spectralweb-metadata']")[0].text)
    assert metadata['plainText']==composed
    assert clean(projection(editor))==clean(composed)
    assert len(nodes(editor,notes))==24 and nodes(editor,svgs)==nodes(O,svgs)
    assert sum(x!=y for x,y in zip(nodes(editor,notes),nodes(O,notes)))==1
    assert [p.read_bytes() for p in inputs2]==before
    assert result['companionSha256']==hashlib.sha256(output.encode()).hexdigest()
    print('Independent lxml full companion audit: complete output byte-exact against independently constructed expected document, source metadata exact, 24 notes and 21 SVGs, inputs unchanged.')
    # Explicit conflict choices on both layers, via the actual combined CLI.
    # Independently construct expected source and full HTML, parse it with
    # lxml and verify exact preserved media and other note payloads.
    identified=re.sub(r'<button\b(?=[^>]*class="note-button")','<button id="combined-audit-note"',original,count=1)
    note_pattern=r'(id="combined-audit-note"[^>]*data-message=")[^"]+'
    Lsrc=base.replace('this.left = null;','this.left = true;',1)
    Rsrc=base.replace('this.left = null;','this.left = false;',1).replace('result.nearestNode = root;','result.nearestNode = node;',1)
    expected_source=Lsrc.replace('result.nearestNode = root;','result.nearestNode = node;',1)
    def variant(doc,src,word,payload):
        return native_metadata(re.sub(note_pattern,lambda m:m[1]+base64.b64encode(payload).decode(),
            doc.replace('.left = <span style="color:#614395">null</span>','.left = <span style="color:#614395">'+word+'</span>',1),count=1),src)
    Ldoc=variant(identified,Lsrc,'true',b'left conflict')
    Rdoc=variant(identified,Rsrc,'false',b'right conflict').replace('result.nearestNode = root;','result.nearestNode = node;',1)
    ancestor_path=Path(d)/'identified.html';ancestor_path.write_bytes(identified.encode())
    for p,s in [(paths[0],Ldoc),(paths[1],Rdoc),(paths[2],Lsrc),(right_path,Rsrc)]:p.write_bytes(s.encode())
    combined_inputs=[ancestor_path,paths[0],paths[1],source,paths[2],right_path]
    before=[p.read_bytes() for p in combined_inputs]
    command=['node',str(root/'spectral-merge-combined-review.cjs'),*map(str,combined_inputs[:3]),
        '--base-source',str(source),'--left-source',str(paths[2]),'--right-source',str(right_path),'--json']
    def review(args,expected_code):
        p=subprocess.run(args,capture_output=True)
        assert p.returncode==expected_code,p.stderr.decode()[:1000]
        return json.loads(p.stdout)
    p=review(command,1)
    assert p['status']=='needs-source-choices'
    manifest=p['choicesTemplate']
    for choice in manifest['source']['choices']:choice['choose']='left'
    choices=Path(d)/'combined-choices.json';choices.write_text(json.dumps(manifest))
    q=review(command+['--choices',str(choices)],1)
    assert q['status']=='needs-rich-choices',q.get('reason')
    manifest=q['choicesTemplate']
    for choice in manifest['rich']['choices']:choice['choose']='right'
    choices.write_text(json.dumps(manifest))
    v=review(command+['--choices',str(choices)],0)
    assert v['status']=='verified-combined-preview'
    assert v['reviewId']==p['reviewId'] and v['inputs']==p['inputs']
    expected=native_metadata(Rdoc.replace('.left = <span style="color:#614395">false</span>','.left = <span style="color:#614395">true</span>',1),expected_source)
    assert v['companionHtml']==expected and v['sourceCandidate']==expected_source
    E=html.fromstring(v['companionHtml'],parser=html.HTMLParser(no_network=True))
    Eeditor=E.xpath("//*[@id='editor']")[0]
    assert clean(projection(Eeditor))==clean(expected_source)
    assert json.loads(E.xpath("//*[@id='spectralweb-metadata']")[0].text)['plainText']==expected_source
    assert len(nodes(Eeditor,notes))==24 and len(nodes(Eeditor,svgs))==21 and nodes(Eeditor,svgs)==nodes(O,svgs)
    assert [p.read_bytes() for p in combined_inputs]==before
    assert v['companionSha256']==hashlib.sha256(expected.encode()).hexdigest()
    print('Independent lxml combined review audit: explicit L4 source choice, independent L100 change, right note choice, all 24 notes and 21 SVGs, exact full companion and source, original six inputs untouched.')
    # Independent source-context reconstruction from the raw source files.
    # The JS report offsets are UTF-16 code units. Derive line boundaries
    # independently in Python with CRLF/CR/LF semantics, then hash the
    # complete local region and relative anchor bounds, not the preview.
    def context_oracle(src,record):
        if record is None:return None
        encoded=src.encode('utf-16-le')
        def units(s):return len(s.encode('utf-16-le'))//2
        starts=[0]+[units(src[:m.end()]) for m in re.finditer(r'\r\n|\r|\n',src)]
        a,b=record['sourceStartRange'],record['sourceEndRange']
        from bisect import bisect_right
        first=max(0,bisect_right(starts,a[0])-2)
        last=min(len(starts)-1,bisect_right(starts,b[1]))
        start=starts[first];end=starts[last+1] if last+1<len(starts) else len(encoded)//2
        text=encoded[2*start:2*end].decode('utf-16-le')
        relative=[n-start for n in a+b]
        expected_hash=hashlib.sha256(json.dumps([text,relative],ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
        assert record['sha256']==expected_hash
        assert record['firstLine']==first+1 and record['lastLine']==last+1
        if not record['previewTruncated']:assert record['preview']==text
        return expected_hash
    context_evidence=v['annotationContext']
    assert context_evidence==q['annotationContext']
    assert context_evidence['reviewId']==v['reviewId'] and context_evidence['candidateSourceSha256']==v['sourceSha256']
    checked=0
    for side,src in [('base',base),('left',Lsrc),('right',Rsrc)]:
        branch=context_evidence['branches'][side]
        assert branch['originalSourceSha256']==hashlib.sha256(src.encode()).hexdigest()
        assert branch['candidateSourceSha256']==hashlib.sha256(expected_source.encode()).hexdigest()
        assert branch['byKind']['note']==24 and branch['byKind']['svg']==21
        assert branch['summary']['annotations']==len(branch['records'])+branch['omitted']
        for record in branch['records']:
            a=context_oracle(src,record['before']);b=context_oracle(expected_source,record['after'])
            if a and b:assert record['flags']['rawChanged']==(a!=b);checked+=1
            if record['status']=='shift-only':assert a==b and record['flags']['shifted']
            assert record['payloadUnchanged']
    assert checked>500
    print(f'Independent Python raw annotation context audit: {checked} exact branch/candidate neighbourhood fingerprints, all 24 notes/21 SVGs counted per branch, evidence bound to original and chosen source.')
    # Selected-output proof: independently extract raw note subtrees
    # (not lxml's reserialization), compare output order with the
    # reported output ordinals, original branch bytes and exact source
    # neighborhood hashes. SVG identity is independently checked above.
    provenance=v['outputAnnotationProvenance']
    assert provenance['reviewId']==v['reviewId']
    assert provenance['sourceSha256']==v['sourceSha256'] and provenance['companionSha256']==v['companionSha256']
    assert provenance['choicesSha256']==hashlib.sha256(json.dumps(v['choicesTemplate'],ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
    assert provenance['summary']['annotations']==322 and provenance['byKind']['note']==24 and provenance['byKind']['svg']==21
    for side in ['base','left','right']:
        assert provenance['branchEvidence'][side]==context_evidence['branches'][side]['evidenceSha256']
    def raw_notes(doc):
        return re.findall(r'<button\b(?=[^>]*class="note-button")[^>]*>[\s\S]*?</button>',doc)
    original_docs={'base':identified,'left':Ldoc,'right':Rdoc}
    original_sources={'base':base,'left':Lsrc,'right':Rsrc}
    raw_by_side={side:[hashlib.sha256(n.encode()).hexdigest() for n in raw_notes(doc)] for side,doc in original_docs.items()}
    displayed_notes=sorted((r for r in provenance['records'] if r['kind']=='note'),key=lambda r:r['outputOrdinal'])
    assert len(displayed_notes)==24
    assert [r['payloadSha256'] for r in displayed_notes]==[hashlib.sha256(n.encode()).hexdigest() for n in raw_notes(expected)]
    chosen=next(r for r in displayed_notes if r['id']=='combined-audit-note')
    assert chosen['origin']['side']=='right' and chosen['origin']['rule']=='explicit-rich-choice'
    assert chosen['compatibleCount']==1 and chosen['payloadSha256']==raw_by_side['right'][0]
    for record in displayed_notes:
        origin=record['origin'];side=origin['side']
        assert record['payloadSha256'] in raw_by_side[side]
        context_oracle(original_sources[side],origin['before'])
        context_oracle(expected_source,origin['after'])
        if not record['placementChanged'] and origin['after']:
            assert origin['after']['sourceStartRange']==record['outputAnchor']['sourceStartRange']
    print('Independent Python output provenance audit: all 24 ordered note payloads exact, explicit selected right-branch note, origin/candidate raw context hashes, trace bound to exact choices and outputs.')
    # The guarded export reruns the exact review; no files on first call.
    export_dir=Path(d)/'new-reviewed-output'
    export_cmd=command[:];export_cmd[1]=str(root/'spectral-merge-export.cjs')
    export_cmd+=['--choices',str(choices),'--output-dir',str(export_dir),'--source-name','kdtree.js']
    e=review(export_cmd,1)
    assert e['status']=='approval-required' and not export_dir.exists()
    approval=e['approvalTemplate'];approval['approved']=True
    approval_path=Path(d)/'approve.json';approval_path.write_text(json.dumps(approval))
    done=review(export_cmd+['--approve',str(approval_path)],0)
    assert done['status']=='exported'
    assert (export_dir/'kdtree.js').read_bytes()==expected_source.encode()
    assert (export_dir/'kdtree.js.html').read_bytes()==expected.encode()
    receipt=json.loads((export_dir/'spectral-merge-receipt.json').read_text())
    assert receipt['inputs']==p['inputs'] and receipt['approval']['companionSha256']==hashlib.sha256(expected.encode()).hexdigest()
    assert receipt['annotationProvenanceSha256']==provenance['evidenceSha256']
    assert [p.read_bytes() for p in combined_inputs]==before
    review_result=subprocess.run(export_cmd+['--approve',str(approval_path)],capture_output=True)
    assert review_result.returncode==2
    print('Independent lxml export audit: first preview writes nothing; exact approved new pair and receipt, original six byte-identical; repeat export refused.')
    # Native review page contains data only, not embedded active source HTML.
    # Independently verify produced page markup and JSON/asset hashes.
    page_cmd=command[:];page_cmd[1]=str(root/'spectral-merge-review-page.cjs')
    page_cmd.remove('--json')
    page_cmd+=['--choices',str(choices),'--output-dir',str(Path(d)/'new-page-output'),'--source-name','kdtree.js']
    page=subprocess.check_output(page_cmd).decode('utf8')
    P=html.fromstring(page,parser=html.HTMLParser(no_network=True))
    scripts=P.xpath('//script');assert len(scripts)==2
    assert not P.xpath('//iframe|//img|//svg|//object|//embed|//audio|//video|//link')
    D=json.loads(scripts[0].text)
    assert D['status']=='verified-combined-preview' and D['complete']['source']==expected_source and D['complete']['companion']==expected
    assert D['annotationContext']==context_evidence
    assert D['outputAnnotationProvenance']==provenance
    assert D['approvalTemplate']['approved'] is False and not (Path(d)/'new-page-output').exists()
    csp=P.xpath('//meta[@http-equiv="Content-Security-Policy"]')[0].get('content')
    for s in [scripts[1].text,P.xpath('//style')[0].text]:
        assert 'sha256-'+base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() in csp
    assert [p.read_bytes() for p in combined_inputs]==before
    print('Independent lxml review page audit: inert complete source/companion exactly match, only trusted static assets/scripts, CSP hashes exact, no export writes.')
    # Exercise the actual extension host merge panel implementation with
    # a minimal VS Code API adapter, then inspect the *generated webview*
    # independently (VM UI tests cover actual authored event handlers).
    host_driver=r"""
const path=require('node:path'),fs=require('node:fs');
const {openMergeReviewPanel}=require('./lib/vscodeMergeReview');
const args=process.argv.slice(1),sides=['base','left','right'];
const uri=p=>({scheme:'file',authority:'',fsPath:path.resolve(p)});
const files=Object.fromEntries(sides.map((s,i)=>[s,{html:uri(args[i]),source:uri(args[i+3])}]));
let panel;
const dispose=()=>({dispose(){}});
const api={workspace:{isTrusted:true,textDocuments:[]},ViewColumn:{Beside:-2},window:{
async showOpenDialog(){return [uri(args[7])];},
async showInputBox(o){return o.value;},
async showWarningMessage(_m,o,button){if(!o.modal)throw Error('Expected explicit native modal');return button;},
createWebviewPanel(_type,_title,_column,options){
 if(options.localResourceRoots.length||options.enableCommandUris!==false)throw Error('unexpected webview capabilities');
 return panel={webview:{html:'',onDidReceiveMessage(f){this.receive=f;return dispose();},postMessage(){return true;}},
 onDidDispose:dispose,dispose(){}};
}}};
const read=()=>JSON.parse(panel.webview.html.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/)[1]);
(async()=>{
openMergeReviewPanel(api,{subscriptions:[]},files);
const choices=JSON.parse(fs.readFileSync(args[6],'utf8'));
let d=read();
await panel.webview.receive({type:'applyChoices',session:d.webview.session,revision:d.webview.revision,choices:{...choices,rich:null}});
d=read();if(d.status!=='needs-rich-choices')throw Error('source phase not verified');
await panel.webview.receive({type:'applyChoices',session:d.webview.session,revision:d.webview.revision,choices});
d=read();if(d.status!=='verified-combined-preview')throw Error('rich phase not verified');
const visualPage=panel.webview.html;
await panel.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});
const prepared=read(),approval=prepared.approvalTemplate;
if(!approval||approval.approved||fs.existsSync(approval.directory))throw Error('Preparation must be read-only');
await panel.webview.receive({type:'confirmExport',session:prepared.webview.session,revision:prepared.webview.revision,approved:true});
const completed=read();
if(!completed.webview.exported)throw Error('Guarded native export not completed');
process.stdout.write(JSON.stringify({visualPage,approval,exported:completed.webview.exported}));
})().catch(e=>{console.error(e.message);process.exitCode=1});
"""
    host_result=json.loads(subprocess.check_output(['node','-e',host_driver,*map(str,combined_inputs),str(choices),str(Path(d))],cwd=root))
    native_out=Path(host_result['exported']['directory'])
    native_approval=host_result['approval']
    assert native_approval['directory']==str(native_out) and native_approval['approved'] is False
    assert (native_out/native_approval['sourceName']).read_bytes()==expected_source.encode()
    assert (native_out/native_approval['companionName']).read_bytes()==expected.encode()
    native_receipt=json.loads((native_out/'spectral-merge-receipt.json').read_text())
    assert native_receipt['annotationProvenanceSha256']==provenance['evidenceSha256'] and native_receipt['approval']['approved'] is True
    host_page=host_result['visualPage']
    W=html.fromstring(host_page,parser=html.HTMLParser(no_network=True))
    WS=W.xpath('//script');assert len(WS)==2
    assert not W.xpath('//iframe|//img|//svg|//object|//embed|//audio|//video|//link')
    WD=json.loads(WS[0].text)
    assert WD['status']=='verified-combined-preview' and WD['complete']['source']==expected_source and WD['complete']['companion']==expected
    assert WD['outputAnnotationProvenance']==provenance and WD['approvalTemplate'] is None
    assert WD['webview']['revision']==3
    wcsp=W.xpath('//meta[@http-equiv="Content-Security-Policy"]')[0].get('content')
    for artifact in [WS[1].text,W.xpath('//style')[0].text]:
        assert 'sha256-'+base64.b64encode(hashlib.sha256(artifact.encode()).digest()).decode() in wcsp
    assert "default-src 'none'" in wcsp and "connect-src 'none'" in wcsp
    permitted=set('svg g rect circle ellipse line polyline polygon path text tspan title desc'.split())
    node_count=0;thumb_count=0
    def walk_thumbnail(node,root_node=False):
        global node_count
        assert node['tag'] in permitted
        for name,value in node['attrs']:
            assert not name.lower().startswith('on') and name not in ['href','xlink:href','style','class','clip-path']
            assert not re.search(r'url\s*\(',value,re.I)
            if name=='id':assert root_node
            if name=='xmlns':assert value=='http://www.w3.org/2000/svg'
        node_count+=1
        for child in node['children']:
            if isinstance(child,dict):walk_thumbnail(child)
    def labels_tree(node):
        def text_tree(n):return ''.join(text_tree(c) if isinstance(c,dict) else c for c in n['children'])
        labels=[]
        if node['tag'] in ['title','desc','text']:labels.append((node['tag'],text_tree(node)))
        for c in node['children']:
            if isinstance(c,dict):labels.extend(labels_tree(c))
        return labels
    previews={**WD['webview']['branches'],'output':WD['webview']['output']}
    for side,overview in previews.items():
        original_html=expected if side=='output' else original_docs[side]
        original_source=expected_source if side=='output' else original_sources[side]
        assert overview['sourceSha256']==hashlib.sha256(original_source.encode()).hexdigest()
        assert overview['companionSha256']==hashlib.sha256(original_html.encode()).hexdigest()
        assert overview['sourcePreview']==original_source and overview['projectionVerified']
        doc=html.fromstring(original_html,parser=html.HTMLParser(no_network=True))
        svgs_found=[r for r in overview['richItems'] if r['kind']=='svg']
        assert len(svgs_found)==21 and overview['diagramThumbnails']==11
        for row in svgs_found:
            t=row['thumbnail']
            if t['state']!='static':continue
            thumb_count+=1;assert t['sourceHash']==row['rawHash']
            raw=re.search(r'<svg\b(?=[^>]*\bid="'+re.escape(row['id'])+r'")[\s\S]*?</svg>',original_html)
            assert raw and hashlib.sha256(raw.group().encode()).hexdigest()==t['sourceHash']
            walk_thumbnail(t['tree'],True)
            original_svg=doc.xpath('//*[@id=$id]',id=row['id'])[0]
            expected_labels=[(n.tag,''.join(n.itertext())) for n in original_svg.iter() if n.tag in ['title','desc','text']]
            assert labels_tree(t['tree'])==expected_labels
    import runpy
    png_oracle=runpy.run_path(str(root/'test'/'audit-review-png.py'))['audit_preview']
    raster_count=0
    for side,overview in previews.items():
        original_html=expected if side=='output' else original_docs[side]
        doc=html.fromstring(original_html,parser=html.HTMLParser(no_network=True))
        row=next(x for x in overview['richItems'] if x['id']=='kd-field')
        assert overview['rasterThumbnails']==1
        actual_img=doc.xpath('//*[@id="kd-field"]')[0]
        raw=re.search(r'<img\b(?=[^>]*\bid="kd-field")[\s\S]*?>',original_html)
        assert raw and hashlib.sha256(raw.group().encode()).hexdigest()==row['rawHash']
        assert png_oracle(actual_img.get('src'),row['rasterThumbnail'],row['rawHash'])==1056*648
        raster_count+=1
    assert raster_count==4 and "img-src data:" in wcsp
    assert thumb_count==44
    for side in ['left','right']:
        diff=WD['webview']['sourceDiffs'][side];assert diff['status']=='changed' and diff['omitted']==0
        raw_base=base.encode('utf-16-le');replay=b'';cursor=0
        for h in diff['hunks']:
            a,b=2*h['start'],2*h['end']
            assert raw_base[a:b].decode('utf-16-le')==h['before']['preview']
            replay+=raw_base[cursor:a]+h['after']['preview'].encode('utf-16-le');cursor=b
        assert (replay+raw_base[cursor:]).decode('utf-16-le')==original_sources[side]
    assert [p.read_bytes() for p in combined_inputs]==before
    print(f'Independent lxml/Python VS Code panel audit: actual host two-stage review, 44 safe static previews across base/left/right/output ({node_count} typed nodes) and 4 canonical PNGs with exact independently inflated scanlines, exact original SVG labels and payload hashes, exact source-only diff replay, inert CSP, explicitly approved new native export with exact receipt, untouched originals.')
