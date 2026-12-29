'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {exactCoordinates,createSourceAnchorPlanner,previewSourceNoteBatch}=require('../lib/sipSourceAnchors');
const {inspectEditorHtml,createEditorBoundaryIndex}=require('../lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const {nativeNoteMarkup}=require('../lib/sipEditorAdapter');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const index=(index,affinity='after-rich')=>({kind:'index',index,space:'source',affinity});
const byte=(offset,affinity='after-rich')=>({kind:'source-byte',offset,affinity});
const line=(line,column,affinity='after-rich')=>({kind:'source',line,column,affinity});
const item=(target,id,text='Explain 🦉 <script>literal</script>')=>({target,payload:{kind:'note',id,text}});
const bad=fn=>assert.throws(fn,e=>e.code==='BAD_TARGET');
const amb=fn=>assert.throws(fn,e=>e.code==='UNMAPPABLE_TARGET');
module.exports=function(test){
    test('exact compact source indices count Unicode scalars and preserve CRLF, tabs, blank lines and final empty line',()=>{
        const s='α\t🦉\r\nX\n\rY\r\n',c=exactCoordinates(s);
        assert.deepEqual(c.resolve(index('1.3')),{utf16Offset:4,byteOffset:7,line:1,column:3,affinity:'after-rich'});
        assert.equal(c.resolve(index('1.end')).utf16Offset,4);
        assert.deepEqual(c.resolve(line(2,0)),{utf16Offset:6,byteOffset:9,line:2,column:0,affinity:'after-rich'});
        assert.equal(c.resolve(index('3.end')).utf16Offset,8); // empty CR line
        assert.equal(c.resolve(index('4.1')).utf16Offset,10);
        assert.equal(c.resolve(index('5.0')).utf16Offset,12);
        assert.deepEqual(c.resolve(index('end')),c.resolve(index('5.end')));
        assert.equal(c.lineCount,5);
        assert.equal(exactCoordinates('').resolve(index('end')).utf16Offset,0);
        assert.equal(exactCoordinates('a').resolve(index('1.end')).utf16Offset,1);
        assert.equal(exactCoordinates('e\u0301').resolve(index('1.2')).utf16Offset,2); // combining mark is scalar, not grapheme
        bad(()=>c.resolve(index('0.0')));bad(()=>c.resolve(index('1.4')));bad(()=>c.resolve(index('2.01+1c')));
        bad(()=>c.resolve(index('2.0\n')));bad(()=>c.resolve(index('6.0')));bad(()=>c.resolve({...index('1.0'),space:'editor'}));
        bad(()=>c.resolve(byte(1))); // split alpha
        bad(()=>c.resolve(byte(4))); // split astral
        bad(()=>c.resolve(byte(8))); // split CRLF
        bad(()=>c.resolve(byte(100)));bad(()=>c.resolve(line(1,-1)));bad(()=>c.describe(3)); // surrogate split
        amb(()=>exactCoordinates('x\ud800'));
    });
    test('exact source index and UTF-8 byte resolutions round-trip 4096 independent Unicode/EOL boundary cases',()=>{
        let seed=0x51c0ffee,n=0;
        const rand=max=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%max;};
        const chars=['a','é','🦉','\t',' ','e','\u0301','β','\u200B'],eols=['\n','\r\n','\r'];
        for(let trial=0;trial<256;trial++){
            const parts=[];
            for(let i=0,len=1+rand(6);i<len;i++)parts.push(Array.from({length:rand(8)},()=>chars[rand(chars.length)]).join(''));
            let s=parts[0];for(let i=1;i<parts.length;i++)s+=eols[rand(eols.length)]+parts[i];
            // Splitting the actual string avoids assuming independent CR and LF
            // remain separate if neighboring empty lines create CRLF.
            const lines=s.split(/\r\n|\r|\n/),breaks=[...s.matchAll(/\r\n|\r|\n/g)].map(m=>m[0]);
            const c=exactCoordinates(s);let offset=0;
            assert.equal(c.lineCount,lines.length);
            lines.forEach((text,j)=>{
                const arr=Array.from(text);
                for(let k=0;k<=arr.length;k++){
                    const at=offset+arr.slice(0,k).join('').length,b=Buffer.byteLength(s.slice(0,at),'utf8');
                    const got=c.resolve(index((j+1)+'.'+k));
                    assert.equal(got.utf16Offset,at);assert.equal(got.byteOffset,b);
                    assert.deepEqual(c.resolve(byte(b)),got);assert.deepEqual(c.resolve(line(j+1,k)),got);
                    n++;
                }
                offset+=text.length+(breaks[j]?.length||0);
            });
            assert.equal(c.resolve(index('end')).utf16Offset,s.length);
        }
        assert.ok(n>=4096,'too few independent boundary checks: '+n);
    });
    test('hidden renderer boundaries, collapsed lines and source mismatch are refused, not clamped',()=>{
        for(const [s,html,i] of [
            ['  x','x','1.0'],['  x','x','1.2'],['x  \r\ny','x<br>y','1.end'],
            ['a\n\n\n\nb','a<br><br>b','3.0'],['\u200B',' ','end'],
            ['x','<div>x</div>','end'],['a b','a  b','1.1']
        ])amb(()=>createSourceAnchorPlanner(s,html).resolve(index(i)));
        amb(()=>createSourceAnchorPlanner('abc','abX'));
        amb(()=>createSourceAnchorPlanner('abc','<span>abc'));
        amb(()=>createSourceAnchorPlanner('abc','abc<script>x</script>'));
    });
    test('EOL-only raw equivalence proves otherwise hidden whitespace positions without a guessed normalized index',()=>{
        const s='  α\t  \r\n\r\n x  ',html='  α\t  <br><br> x  ',p=createSourceAnchorPlanner(s,html);
        const a=p.resolve(index('1.1')),b=p.resolve(index('1.end')),c=p.resolve(index('end'));
        assert.equal(a.mappingMode,'exact-raw-eol');assert.equal(a.projectionOffset,null);assert.equal(a.rawHtmlOffset,1);
        assert.equal(b.editorProjectionOffset,6);assert.equal(b.rawHtmlOffset,6);
        assert.equal(c.editorProjectionOffset,s.length-2);assert.equal(c.rawHtmlOffset,html.length);
        const plan=previewSourceNoteBatch(s,html,[item(index('1.1'),'ws-start'),item(index('1.end'),'ws-end'),item(index('end'),'ws-eof')]);
        assert.equal(createEditorBoundaryIndex(plan.editorHtml).raw,createEditorBoundaryIndex(html).raw);
        const collapsed=createSourceAnchorPlanner('a\n\n\n\nb','a<br><br><br><br>b');
        assert.equal(collapsed.resolve(index('3.0')).mappingMode,'exact-raw-eol');
        amb(()=>createSourceAnchorPlanner('a\n\n\n\nb','a<br><br>b').resolve(index('3.0')));
        const blank=createSourceAnchorPlanner('  ','  ');
        assert.equal(blank.resolve(index('1.1')).rawHtmlOffset,1);
        assert.equal(createSourceAnchorPlanner('','').resolve(index('end')).rawHtmlOffset,0);
    });
    test('literal entity and astral boundaries map to exact serialized HTML offsets without splitting encoded text',()=>{
        const s='a < 🦉 & β',html='<span>a &lt; &#x1f989; &amp; β</span>',p=createSourceAnchorPlanner(s,html);
        const a=p.resolve(index('1.3'));assert.equal(a.kind,'text');assert.equal(a.utf16Offset,3);assert.equal(a.textUtf16Offset,3);
        assert.equal(a.rawHtmlOffset,html.indexOf('&lt;')+4);
        const b=p.resolve(index('1.5'));assert.equal(b.utf16Offset,6);assert.equal(b.textUtf16Offset,6);
        assert.equal(b.rawHtmlOffset,html.indexOf('&#x1f989;')+'&#x1f989;'.length);
        const c=p.resolve(byte(Buffer.byteLength('a < 🦉 &','utf8')));
        assert.equal(c.rawHtmlOffset,html.indexOf('&amp;')+5);
        const result=previewSourceNoteBatch(s,html,[item(index('1.3'),'entity'),item(index('1.5'),'astral')]);
        assert.equal(result.editorHtml,html.slice(0,a.rawHtmlOffset)+nativeNoteMarkup('entity',item(null,'').payload.text)+html.slice(a.rawHtmlOffset,b.rawHtmlOffset)+nativeNoteMarkup('astral',item(null,'').payload.text)+html.slice(b.rawHtmlOffset));
        assert.equal(result.rawProjectionUnchanged,true);
    });
    test('before/after rich affinity surrounds a whole contiguous atomic group without moving existing content',()=>{
        const rich='<button class="note-button" id="old">N</button><svg id="diagram"><text>Hi</text></svg><audio id="sound"></audio>';
        const s='abcd',html='<span>ab</span>'+rich+'<span>cd</span>';
        const p=createSourceAnchorPlanner(s,html);
        const a=p.resolve(index('1.2','before-rich')),b=p.resolve(index('1.2','after-rich'));
        assert.equal(a.kind,'child-boundary');assert.deepEqual(a.parentPath,[]);assert.equal(a.richCount,3);
        assert.equal(a.rawHtmlOffset,'<span>ab</span>'.length);assert.equal(b.rawHtmlOffset,a.rawHtmlOffset+rich.length);
        assert.equal(b.childOffset,a.childOffset+3);
        const items=[item(index('1.2','after-rich'),'a1'),item(index('1.2','before-rich'),'b1'),item(index('1.2','before-rich'),'b2')];
        const result=previewSourceNoteBatch(s,html,items);
        assert.equal(result.editorHtml,html.slice(0,a.rawHtmlOffset)+nativeNoteMarkup('b1',items[1].payload.text)+nativeNoteMarkup('b2',items[2].payload.text)+rich+nativeNoteMarkup('a1',items[0].payload.text)+html.slice(b.rawHtmlOffset));
        assert.equal(result.plans.length,3);
        const edge=createSourceAnchorPlanner('ab','<img id="lead">ab<svg id="trail"></svg>');
        assert.equal(edge.resolve(index('1.0','before-rich')).rawHtmlOffset,0);
        assert.equal(edge.resolve(index('end','after-rich')).rawHtmlOffset,'<img id="lead">ab<svg id="trail"></svg>'.length);
    });
    test('safe structural child boundaries and line-end anchors; refuse opaque, multiple groups or invalid parent',()=>{
        const html='<div>ab</div><div>cd</div>',s='ab\ncd',p=createSourceAnchorPlanner(s,html);
        const e=p.resolve(index('1.end'));assert.deepEqual(e.parentPath,[0]);assert.equal(e.rawHtmlOffset,7); // immediately before first </div>
        const n=p.resolve(index('2.0'));assert.deepEqual(n.parentPath,[]);assert.equal(n.rawHtmlOffset,'<div>ab</div>'.length);
        const breaks=createSourceAnchorPlanner('a\r\nb','a<br>b');
        assert.equal(breaks.resolve(index('1.end')).rawHtmlOffset,1);
        assert.equal(breaks.resolve(index('2.0')).rawHtmlOffset,5);
        const styled=createSourceAnchorPlanner('abcd','<span>ab</span><span>cd</span>');
        assert.deepEqual(styled.resolve(index('1.2')).parentPath,[]);
        for(const html of ['<a href="#x">abcd</a>','<span contenteditable="false">abcd</span>','<ul>abcd</ul>',
            'ab<!--opaque-->cd','ab<span></span>cd','ab<button id="one">N</button><span><svg id="two"></svg></span>cd',
            'ab<span contenteditable="false"><svg id="n"></svg></span>cd']){
            amb(()=>createSourceAnchorPlanner('abcd',html).resolve(index('1.2')));
        }
        const noRich=createSourceAnchorPlanner('abcd','<span id="duplicate">ab</span><span id="duplicate">cd</span>');
        assert.equal(noRich.resolve(index('1.2')).rawHtmlOffset,'<span id="duplicate">ab</span>'.length);
        bad(()=>previewSourceNoteBatch('abcd','<span id="duplicate">ab</span><span id="duplicate">cd</span>',[item(index('1.2'),'duplicate')]));
    });
    test('batch preview refuses duplicate supplied IDs, malformed text and unmappable second item without any mutation',()=>{
        const s='ab  \ncd',html='ab<br>cd',good=item(index('1.1'),'ok'),badTarget=item(index('1.end'),'bad');
        const frozen=Object.freeze([good,badTarget]);
        amb(()=>previewSourceNoteBatch(s,html,frozen));assert.equal(html,'ab<br>cd');
        bad(()=>previewSourceNoteBatch(s,html,[good,{...good}]));
        bad(()=>previewSourceNoteBatch(s,html,[item(index('1.1'),'editor')]));
        bad(()=>previewSourceNoteBatch(s,html,[item(index('1.1'),'x','\ud800')]));
        bad(()=>previewSourceNoteBatch(s,html,[item(index('1.1'),'x','\0')]));
    });
    test('source and repeated editor-boundary work budgets reject rather than allocate or guess indefinitely',()=>{
        amb(()=>exactCoordinates('a'.repeat(500001)));
        const s='a'.repeat(100000),p=createSourceAnchorPlanner(s,s);
        for(let i=0;i<19;i++)assert.equal(p.resolve(index('1.1')).textUtf16Offset,1);
        amb(()=>p.resolve(index('1.1')));
    });
    test('actual shipped kdtree source indexes produce exact inserted-note markup, all original notes and diagrams retained',()=>{
        const src=fs.readFileSync(path.join(__dirname,'../../../kdtree.js'),'utf8'),full=fs.readFileSync(path.join(__dirname,'../../../kdtree.js.html'),'utf8');
        const fragment=extractEditorInnerHtml(full),before=inspectEditorHtml(full,{sourceText:src,sourceByteHash:sha(src)});
        assert.equal(before.projectionVerified,true);
        const targets=['4.5','4.end','12.4','100.10','100.end'],items=targets.map((x,i)=>item(index(x),'sip-kd-'+i));
        const result=previewSourceNoteBatch(src,fragment,items);
        const independent=src.split(/\r\n|\r|\n/);
        for(const p of result.plans){
            const [line,col]=targets[p.ordinal].split('.'),chars=Array.from(independent[Number(line)-1]);
            assert.equal(p.anchor.line,Number(line));assert.equal(p.anchor.column,col==='end'?chars.length:Number(col));
            assert.equal(sha(src),before.sourceHash);
            assert.ok(result.editorHtml.includes(p.markup));
        }
        const after=inspectEditorHtml(full.replace(fragment,result.editorHtml),{sourceText:src,sourceByteHash:sha(src)});
        assert.equal(after.projectionVerified,true);
        const original=before.inventory.filter(x=>x.kind==='note'||x.kind==='svg').map(x=>[x.kind,x.id,x.rawHash]);
        const retained=after.inventory.filter(x=>(x.kind==='note'||x.kind==='svg')&&!x.id?.startsWith('sip-kd-')).map(x=>[x.kind,x.id,x.rawHash]);
        assert.equal(original.filter(x=>x[0]==='note').length,24);assert.equal(original.filter(x=>x[0]==='svg').length,21);
        assert.deepEqual(retained,original);
        assert.equal(after.inventory.filter(x=>x.id?.startsWith('sip-kd-')).length,5);
        assert.equal(createEditorBoundaryIndex(result.editorHtml).raw,createEditorBoundaryIndex(fragment).raw);
        amb(()=>createSourceAnchorPlanner(src,fragment).resolve(index('end'))); // hidden editor suffix, explicit refusal
    });
};
