'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {prepareStyledText}=require('../lib/sipStyledText');
const {validatePreparedTree,prepareStaticSvg}=require('../lib/sipStaticSvg');
const {previewStaticRichBatch}=require('../lib/sipStaticSvgPreview');
const {createEditorBoundaryIndex,inspectEditorHtml,compareEditorHtml}=require('../lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const {previewSvgThumbnail}=require('../lib/mergeSvgThumbnail');
const {createHash}=require('node:crypto');
const sourceHash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const payload=(text,style={},id='expl1')=>({kind:'styled-text',text,style,id});
const idx=index=>({kind:'index',space:'source',index,affinity:'after-rich'});
const attr=(n,key)=>n.attrs.find(a=>a[0]===key)?.[1];
const children=(t,tag)=>t.children.filter(n=>n.tag===tag);
module.exports=function(test){
    test('styled text creates a bounded inert literal SVG with explicit typography, readable palette and blank lines',()=>{
        const literal='  A  & <script> " 🦉 日本語  \n\n  Second line.\n';
        const p=prepareStyledText(payload(literal,{bold:true,italic:true,underline:true,monospace:true,foreground:'#004488',background:'#FFEEDD'}),'expl1');
        assert.equal(validatePreparedTree(p.tree,p.id),p.markup);
        assert.equal(children(p.tree,'desc')[0].children.join(''),literal);
        const lines=children(p.tree,'text');
        assert.equal(lines.length,4);
        assert.deepEqual(lines.map(n=>n.children.join('')),literal.split('\n'));
        assert.deepEqual(lines.map(n=>attr(n,'y')),['28','52','76','100']);
        for(const n of lines){
            assert.equal(attr(n,'font-weight'),'bold');assert.equal(attr(n,'font-style'),'italic');
            assert.equal(attr(n,'text-decoration'),'underline');assert.equal(attr(n,'white-space'),'pre');
            assert.equal(attr(n,'font-family'),'monospace');assert.equal(attr(n,'fill'),'#004488');
        }
        assert.equal(attr(children(p.tree,'rect')[0],'fill'),'#FFEEDD');
        assert.equal(attr(p.tree,'role'),'img');assert.equal(attr(p.tree,'contenteditable'),'false');
        assert.ok(Number(attr(p.tree,'width'))<=4096&&Number(attr(p.tree,'height'))<=4096);
        assert.ok(!p.markup.includes('<script>'));assert.ok(p.markup.includes('&lt;script&gt;'));
        assert.equal(createEditorBoundaryIndex(p.markup).raw,'');
    });
    test('styled text supports explicit default and false flags without admitting CSS, event, URL or HTML capabilities',()=>{
        const p=prepareStyledText({kind:'styled-text',text:'A sensible default.'},'e');
        const n=children(p.tree,'text')[0];
        assert.equal(attr(n,'font-weight'),'normal');assert.equal(attr(n,'font-style'),'normal');assert.equal(attr(n,'text-decoration'),'none');
        assert.equal(attr(n,'font-family'),'sans-serif');
        const falseFlags=prepareStyledText(payload('literal',{bold:false,italic:false,underline:false,monospace:false}),'expl1');
        assert.equal(attr(children(falseFlags.tree,'text')[0],'font-family'),'sans-serif');
        for(const style of [{fontSize:50},{bold:'true'},{foreground:'url(https://example.invalid)'},{background:'#FF0000;fill:red'},
            {underline:1},{foreground:'#fff'},{foreground:'#FF0000',background:'#FF0000'},null,[],{background:'white'}])
            assert.throws(()=>prepareStyledText(payload('x',style),'expl1'),e=>e.code==='UNSAFE_CONTENT');
        for(const data of ['','   \n','x\tq','x\r\ny','x\r','x\u2028','x\u2029','x\u0000','x\u202ey','x\u00a0q','x\ud800','x\u2028y','x\uFFFF'])
            assert.throws(()=>prepareStyledText(payload(data),'expl1'),e=>e.code==='UNSAFE_CONTENT',JSON.stringify(data));
        assert.throws(()=>prepareStyledText(payload('x'.repeat(73)),'expl1'),e=>e.code==='LIMIT');
        assert.throws(()=>prepareStyledText(payload(Array(25).fill('x').join('\n')),'expl1'),e=>e.code==='LIMIT');
        assert.throws(()=>prepareStyledText({...payload('x'),evil:'ignored?'},'expl1'),e=>e.code==='UNSAFE_CONTENT');
        assert.throws(()=>prepareStyledText(payload('x'),'wrong'),e=>e.code==='UNSAFE_CONTENT');
        for(const raw of ['<text white-space="url(x)">x</text>','<text text-decoration="url(x)">x</text>',
            '<rect width="1" text-decoration="underline"/>','<text white-space="pre;fill:red">x</text>'])
            assert.throws(()=>prepareStaticSvg({kind:'svg',svg:'<svg viewBox="0 0 10 10">'+raw+'</svg>',alt:'a'},'d'),e=>e.code==='UNSAFE_CONTENT');
    });
    test('review recognizes only an entire byte-identical canonical styled card, never a similar label or inconsistent description',()=>{
        const {recognizeStyledExplanation}=require('../lib/styledExplanationReview');
        const text='  A & <script> 🦉  \n\nNext';
        const p=prepareStyledText(payload(text,{bold:true,italic:true,underline:true,monospace:true,foreground:'#004488',background:'#FFEEDD'}),'expl1');
        const evidence=recognizeStyledExplanation(p.markup,'expl1');
        assert.deepEqual(evidence,{text,style:{bold:true,italic:true,underline:true,monospace:true,foreground:'#004488',background:'#FFEEDD'},
            lines:3,scalars:Array.from(text).length,representation:'sip-styled-text-v1'});
        for(const raw of [p.markup.replace('Styled explanation</title>','Imitation</title>'),
            p.markup.replace('<desc>','<desc>Extra '),p.markup.replace('>Next</text>','>Other</text>'),
            p.markup.replace('font-weight="bold"','font-weight="normal"'),p.markup.replace('white-space="pre"','white-space="normal"'),
            p.markup.replace('<rect ','<rect onload="alert(1)" '),p.markup.replace('</svg>','<script>bad</script></svg>'),
            p.markup.replace('<title>',' <title>'),p.markup.replace('role="img"','role="presentation"'),
            '<svg width="10" height="10" id="expl1" role="img" aria-label="Styled explanation" contenteditable="false"><desc>spoof</desc></svg>'])
            assert.equal(recognizeStyledExplanation(raw,'expl1'),null,raw.slice(0,100));
        assert.equal(recognizeStyledExplanation(p.markup,'another'),null);
        assert.equal(recognizeStyledExplanation('x'.repeat(65537),'expl1'),null);
        const cases=[p.markup,p.markup.replace('>Next</text>','>Altered</text>')];
        for(const [i,raw] of cases.entries()){
            const r=inspectEditorHtml('<div id="editor">x'+raw+'</div>',{sourceText:'x',sourceByteHash:sourceHash('x')});
            assert.equal(r.projectionVerified,true);
            const a=r.inventory.find(x=>x.id==='expl1');assert.equal(a.kind,'svg');
            assert.equal(a.rawHash,sourceHash(raw));
            assert.equal(Boolean(a.styledExplanation),i===0);
        }
    });
    test('styled explanation edits and source changes remain distinct in semantic review and safe reconciliation',()=>{
        const {reconcileRichLayer}=require('../lib/reconcileRichLayer');
        const source='head\nalpha beta\ntail',fragment='head<br>alpha beta<br>tail';
        const a=previewStaticRichBatch(source,fragment,[{target:idx('2.5'),payload:payload('  A proof.  \nNext step.') }]);
        const b=previewStaticRichBatch(source,fragment,[{target:idx('2.5'),payload:payload('  A proof.  \nRevised step.',{bold:true}) }]);
        const wrap=x=>'<html><body><div id="editor">'+x+'</div></body></html>';
        const d=compareEditorHtml(wrap(a.editorHtml),wrap(b.editorHtml),{leftSource:source,rightSource:source});
        assert.equal(d.source.changed,false);assert.equal(d.projectionsVerified,true);
        assert.equal(d.rich.summary.modified,1);assert.equal(d.rich.changes[0].kind,'svg');assert.equal(d.rich.changes[0].method,'stable-id');
        assert.equal(d.rich.changes[0].before.styledExplanation.text,'  A proof.  \nNext step.');
        assert.equal(d.rich.changes[0].after.styledExplanation.text,'  A proof.  \nRevised step.');
        assert.equal(d.rich.changes[0].after.styledExplanation.style.bold,true);
        const current='new head\nalpha beta\nnew tail',reconciled=reconcileRichLayer(a.editorHtml,source,current);
        assert.ok(reconciled.html,JSON.stringify(reconciled));assert.equal(reconciled.unresolved,0);
        assert.ok(reconciled.html.includes(a.plans[0].markup));
        assert.equal(createEditorBoundaryIndex(reconciled.html).raw,current);
        const changed=compareEditorHtml(wrap(a.editorHtml),wrap(reconciled.html),{leftSource:source,rightSource:current});
        assert.equal(changed.source.changed,true);assert.equal(changed.projectionsVerified,true);
        assert.ok(!changed.rich.changes.some(c=>c.kind==='svg'&&['modified','removed','added'].includes(c.type)));
    });
    test('styled explanations compose with actual rich anchors, notes and typed SVG on the real kdtree walkthrough',()=>{
        const f=path.join(__dirname,'../../../kdtree.js'),source=fs.readFileSync(f,'utf8'),carrier=fs.readFileSync(f+'.html','utf8'),fragment=extractEditorInnerHtml(carrier);
        const items=[{target:idx('4.5'),payload:payload('  Why partition?  \nRetain the invariant.',{bold:true})},
            {target:idx('4.5'),payload:{kind:'note',text:'A note',id:'n1'}},
            {target:idx('4.5'),payload:{kind:'svg',svg:'<svg width="12" height="12"><circle r="3"/></svg>',alt:'diagram',id:'d1'}},
            {target:{kind:'editor-edge',at:'end'},payload:payload('End of walkthrough.',{},'end_expl')}];
        const result=previewStaticRichBatch(source,fragment,items);
        assert.equal(result.plans.map(x=>x.kind).join(','),'styled-text,note,svg,styled-text');
        assert.equal(result.plans.reduce((s,p)=>s.replace(p.markup,''),result.editorHtml),fragment);
        assert.equal(createEditorBoundaryIndex(result.editorHtml).raw,createEditorBoundaryIndex(fragment).raw);
        assert.ok(result.editorHtml.indexOf('id="expl1"')<result.editorHtml.indexOf('id="n1"'));
        assert.ok(result.editorHtml.indexOf('id="n1"')<result.editorHtml.indexOf('id="d1"'));
        const h=carrier.replace(fragment,result.editorHtml);
        const inspected=inspectEditorHtml(h,{sourceText:source,sourceByteHash:sourceHash(source)});
        assert.equal(inspected.projectionVerified,true);
        assert.equal(fs.readFileSync(f,'utf8'),source);assert.equal(fs.readFileSync(f+'.html','utf8'),carrier);
        const indexed=inspected.inventory.find(x=>x.id==='expl1');
        assert.ok(indexed,'styled explanation retained as semantic SVG');
        const thumb=previewSvgThumbnail(result.editorHtml,indexed,'thumb_expl');
        assert.equal(thumb.state,'static');assert.equal(children(thumb.tree,'desc')[0].children.join(''),'  Why partition?  \nRetain the invariant.');
    });
};
