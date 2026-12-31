'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFileSync,spawnSync}=require('node:child_process');
const {compareEditorHtml,inspectEditorHtml}=require('../lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const {reconcileRichLayer}=require('../lib/reconcileRichLayer');
const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(x).digest('hex');
function layer(source,markup,extra=''){
    let m=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    return '<html><body>'+extra+'<div id="editor" data-source-file="test.js">\n'+markup+
        '\n</div>\n<script id="spectralweb-metadata" type="application/json">'+m+'</script></body></html>';
}
const note=(text,id='')=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="'+Buffer.from(text).toString('base64')+'">N</button>';
const svg=(id,width)=>'<svg id="'+id+'" width="'+width+'"><text>diagram</text></svg>';
module.exports=function(test){

    test('exact repeated formatting tag evidence does not alias summaries, subtree, context or source identity, including cache bounds',()=>{
        const a='<span class="foo bar" style="color:red">',b='<span style="color:red" class="bar foo">',close='</span>';
        const source='first\nsecond\nthird\nfourth';
        const html=layer(source,a+'first'+close+'<br>'+a+'second'+close+'<br>'+b+'third'+close+'<br>'+a+'fourth'+close);
        const inv=inspectEditorHtml(html,{sourceText:source,sourceByteHash:hash(source)});
        assert.ok(inv.projectionVerified);assert.equal(inv.inventory.length,4);
        const [one,two,three,four]=inv.inventory;
        const expected=hash(JSON.stringify(['span',[['class','bar foo'],['style','color:red']]]));
        for(const r of inv.inventory)assert.equal(r.semanticHash,expected);
        assert.equal(one.rawHash,hash(a+close));assert.equal(two.rawHash,one.rawHash);assert.equal(four.rawHash,one.rawHash);assert.equal(three.rawHash,hash(b+close));assert.notEqual(three.rawHash,one.rawHash);
        assert.equal(one.subtreeHash,hash(a+'first'+close));assert.equal(two.subtreeHash,hash(a+'second'+close));assert.notEqual(one.subtreeHash,two.subtreeHash);
        assert.notEqual(one.anchor.key,two.anchor.key);assert.notEqual(one.anchor.contextKey,two.anchor.contextKey);assert.equal(two.anchor.line,2);
        assert.notEqual(one.attributeSummary,two.attributeSummary);assert.notEqual(one.attributeSummary[0],two.attributeSummary[0]);
        const saved=two.attributeSummary[0].hash;one.attributeSummary[0].hash='altered';assert.equal(two.attributeSummary[0].hash,saved);
        // Exceed memo-entry bound; evidence for the cold tail and first
        // repeated spelling remains exact, not an approximate signature.
        const rows=Array.from({length:1050},(_,i)=>'v'+i),opens=rows.map((_,i)=>'<span style="color:#'+i.toString(16).padStart(6,'0')+'">');
        const bigSource=rows.join('\n')+'\nlast',big=inspectEditorHtml(layer(bigSource,rows.map((r,i)=>opens[i]+r+close).join('<br>')+'<br>'+opens[0]+'last'+close),{sourceText:bigSource,sourceByteHash:hash(bigSource)});
        assert.ok(big.projectionVerified);assert.equal(big.inventory.length,1051);
        for(const i of [0,1023,1024,1049]){const r=big.inventory[i];assert.equal(r.rawHash,hash(opens[i]+close));assert.equal(r.subtreeHash,hash(opens[i]+rows[i]+close));assert.equal(r.anchor.line,i+1);}
        assert.equal(big.inventory.at(-1).rawHash,big.inventory[0].rawHash);assert.notEqual(big.inventory.at(-1).subtreeHash,big.inventory[0].subtreeHash);
        const again=inspectEditorHtml(layer('new',a+'new'+close),{sourceText:'new',sourceByteHash:hash('new')});
        assert.equal(again.inventory[0].semanticHash,expected);assert.equal(again.inventory[0].subtreeHash,hash(a+'new'+close));assert.equal(again.inventory[0].attributeSummary[0].hash,saved);
    });
    test('semantic diff separates note/style/media changes from identical declared source',()=>{
        const old='let n = 1;';
        const L=layer(old,'let <b id="marked" style="color:red">n</b> = 1;'+note('old','n1')+svg('chart',100));
        const R=layer(old,'let <b id="marked" style="color:blue">n</b> = 1;'+note('new','n1')+svg('chart',200));
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,false);assert.equal(d.source.mode,'declared-source-text');
        assert.equal(d.projectionsVerified,true);
        assert.equal(d.rich.summary.modified,3);
        assert.deepEqual(d.rich.changes.map(x=>x.kind).sort(),['formatting','note','svg']);
        const change=d.rich.changes.find(x=>x.kind==='note');
        assert.equal(change.method,'stable-id');assert.equal(change.before.notePreview,'old');assert.equal(change.after.notePreview,'new');
        const style=d.rich.changes.find(x=>x.kind==='formatting').attributeChanges.find(a=>a.name==='style');
        assert.equal(style.before.preview,'color:red');assert.equal(style.after.preview,'color:blue');
        const payload=change.attributeChanges.find(a=>a.name==='data-message');assert.equal(payload.before.preview,undefined);
        assert.ok(change.before.subtreeHash);assert.equal(change.before.editorRange.unit,'utf16-code-unit');
    });
    test('authored rich atoms and descendants retain marker-named classes in semantic diff; real cursors stay transient',()=>{
        const a='code',svg='<svg id="diagram" class="cursor" width="60"><g class="cursor-marker"><text class="line-number">before</text></g></svg>',
            note='<button id="n" class="note-button cursor-marker" data-message="bm90ZQ=="><span class="cursor">original label</span></button>';
        const L=layer(a,a+svg+note+'<span id="transient-left" class="cursor">left marker</span>');
        const R=layer(a,a+svg.replace('before','after')+note.replace('original label','changed label')+'<span id="transient-right" class="cursor">right marker</span>');
        const left=inspectEditorHtml(L);
        assert.equal(left.projectionVerified,true);
        assert.deepEqual(left.inventory.map(x=>x.id).sort(),['diagram','n']);
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,false);
        assert.equal(d.projectionsVerified,true);
        assert.equal(d.rich.summary.modified,2);
        for(const id of ['diagram','n']){
            const c=d.rich.changes.find(x=>x.before?.id===id);
            assert.ok(c?.contentChanged,id);
            assert.equal(c.method,'stable-id');
        }
    });
    test('code change and annotation change are independently reported',()=>{
        const L=layer('head\nlet n=1;\ntail','head<br/>let n=1;'+note('old explanation','n1')+'<br/>tail');
        const R=layer('head\nlet n=2;\ntail','head<br/>let n=2;'+note('new explanation','n1')+'<br/>tail');
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,true);assert.equal(d.source.hunks.length,1);
        assert.equal(d.source.hunks[0].deleted,'1');assert.equal(d.source.hunks[0].inserted,'2');
        assert.equal(d.rich.summary.modified,1);
        assert.equal(d.rich.changes[0].anchorChanged,true);
        assert.equal(d.rich.changes[0].after.notePreview,'new explanation');
    });
    test('source insertion before a uniquely anchored note does not falsely report a note modification',()=>{
        const L=layer('head\nanchor\ntail','head<br/>anchor'+note('unchanged')+'<br/>tail');
        const R=layer('prefix\nhead\nanchor\ntail','prefix<br/>head<br/>anchor'+note('unchanged')+'<br/>tail');
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,true);
        assert.equal(d.rich.summary.modified,0);assert.equal(d.rich.changes.length,0);
        assert.equal(d.rich.summary.unchanged,1);
    });
    test('unchanged note on adjacent altered code is classified as context review rather than content change',()=>{
        const L=layer('head\nanchor\ntail','head<br/>anchor'+note('unchanged','id1')+'<br/>tail');
        const R=layer('new head\nanchor\ntail','new head<br/>anchor'+note('unchanged','id1')+'<br/>tail');
        const d=compareEditorHtml(L,R);
        assert.equal(d.rich.summary.modified,0);assert.equal(d.rich.summary.contextReview,1);
        assert.equal(d.rich.changes[0].type,'context-changed-review');
        assert.equal(d.rich.changes[0].contentChanged,false);
    });
    test('unique anonymous note content at different source anchor is distinguished from a new note',()=>{
        const L=layer('a\nb','a'+note('move me')+'<br/>b');
        const R=layer('a\nb','a<br/>b'+note('move me'));
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,false);assert.equal(d.rich.summary.anchorChanged,1);
        assert.equal(d.rich.changes[0].type,'anchor-changed');assert.ok(['unique-content','unique-subtree'].includes(d.rich.changes[0].method));
        assert.equal(d.rich.summary.added,0);assert.equal(d.rich.summary.removed,0);
    });
    test('identical anonymous notes at ambiguous duplicate anchors are grouped, never arbitrary matched',()=>{
        const L=layer('repeat\nrepeat','repeat'+note('same')+'<br/>repeat'+note('same'));
        const R=layer('repeat\nrepeat','repeat'+note('same')+note('same')+'<br/>repeat');
        // Both old notes have the same line/column key; local context may
        // resolve one but duplicates left at one target must not be paired by ordinal.
        const d=compareEditorHtml(L,R);
        assert.equal(d.rich.ambiguous.length,1);assert.equal(d.rich.ambiguous[0].before.length,2);assert.equal(d.rich.ambiguous[0].after.length,2);
        assert.equal(d.rich.summary.added,0);assert.equal(d.rich.summary.removed,0);
        assert.ok(d.rich.summary.modified===0);
        const identical=compareEditorHtml(L,L);assert.equal(identical.rich.changes.length,0);assert.equal(identical.rich.ambiguous.length,0);
    });
    test('distinct explicit annotation IDs at identical anchors are removals/additions, never inferred modifications',()=>{
        const old=layer('x','x'+note('old','removed'));
        const newer=layer('x','x'+note('new','added'));
        const r=compareEditorHtml(old,newer);
        assert.equal(r.rich.summary.modified,0);assert.equal(r.rich.summary.removed,1);assert.equal(r.rich.summary.added,1);
        assert.deepEqual(r.rich.changes.map(c=>c.type).sort(),['added','removed']);
        const a=layer('x','x'+note('same','a')+note('same','b'));
        const b=layer('x','x'+note('same','c')+note('same','d'));
        const q=compareEditorHtml(a,b);
        assert.equal(q.rich.ambiguous.length,0);assert.equal(q.rich.summary.added,2);assert.equal(q.rich.summary.removed,2);
    });
    test('attribute order/quoting difference is serialization-only, not content change',()=>{
        const L=layer('x','x<button class="note-button" id="n" data-message="bm90ZQ==">N</button>');
        const R=layer('x',"x<button id='n' data-message='bm90ZQ==' class='note-button'>N</button>");
        const d=compareEditorHtml(L,R);
        assert.equal(d.rich.summary.modified,0);assert.equal(d.rich.summary.serializationOnly,1);
        assert.equal(d.rich.changes[0].type,'serialization-only');
    });
    test('duplicate IDs never accepted as stable identity',()=>{
        const L=layer('a\nb','a'+note('one','dup')+'<br/>b'+note('two','dup'));
        const R=layer('a\nb','a'+note('different','dup')+'<br/>b'+note('two','dup'));
        const d=compareEditorHtml(L,R);
        assert.ok(d.left.warnings.some(x=>/duplicate editor ID/.test(x)));
        assert.ok(d.rich.changes.every(x=>x.method!=='stable-id'));
    });
    test('missing metadata and projection mismatch are clearly distinguished from authoritative source',()=>{
        const noMeta='<html><body><div id="editor">one'+note('x')+'</div></body></html>';
        const d=compareEditorHtml(noMeta,noMeta);
        assert.equal(d.source.mode,'projection-comparison-only');assert.equal(d.projectionsVerified,false);
        const stale=layer('old','new'+note('n'));
        const x=inspectEditorHtml(stale,{sourceText:'new'});
        assert.equal(x.metadataMatchesFile,false);assert.equal(x.projectionVerified,true);
        const y=inspectEditorHtml(stale,{sourceText:'different'});
        assert.equal(y.projectionVerified,false);assert.ok(y.warnings.some(w=>/projection does not match/.test(w)));
    });
    test('table source projection and opaque unknown nodes are explicit; malformed editor safely unavailable',()=>{
        const table=layer('a\tb\nc\td','<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>');
        const a=inspectEditorHtml(table);
        assert.equal(a.projectionVerified,true);assert.equal(a.projection,'a\tb\nc\td');
        const unknown=inspectEditorHtml(layer('x','<custom-box>x</custom-box>'));
        assert.equal(unknown.analysisAvailable,true);assert.equal(unknown.projectionVerified,false);
        assert.equal(unknown.inventoryConfidence,'partial-opaque');
        assert.equal(unknown.inventory[0].category,'opaque');
        const bad=inspectEditorHtml(layer('x','<b>x</i>'));
        assert.equal(bad.analysisAvailable,false);assert.ok(bad.warnings.some(w=>/unverifiable/.test(w)));
    });
    test('raw source ranges report ambiguity where renderer trimmed hidden bytes',()=>{
        const s='\troot  \r\n\r\n\r\nnext\r\n';
        const h=layer(s,'root'+note('here','x')+'<br/><br/>next');
        const a=inspectEditorHtml(h,{sourceText:s});
        assert.equal(a.projectionVerified,true);
        const n=a.inventory.find(x=>x.kind==='note');
        assert.equal(n.anchor.sourceMappingUnique,false);
        assert.deepEqual(n.anchor.sourceStartRange,[5,7]);
    });
    test('read-only CLI uses actual source file bytes, exits on change, and leaves files untouched',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-semantic-diff-'));
        try{
            const a='let x=1;\r\n',b='let x=1;\n';
            const paths=['a.html','b.html','a.js','b.js'].map(x=>path.join(dir,x));
            const values=[layer(a,'let x=1;'+note('old','n')),layer(b,'let x=1;'+note('new','n')),a,b];
            await Promise.all(paths.map((p,i)=>fs.writeFile(p,values[i])));
            const cli=path.resolve(__dirname,'../spectral-diff.cjs');
            const run=spawnSync(process.execPath,[cli,paths[0],paths[1],'--left-source',paths[2],'--right-source',paths[3],'--json','--exit-code'],{encoding:'utf8'});
            assert.equal(run.status,1,run.stderr);
            const d=JSON.parse(run.stdout);assert.equal(d.source.mode,'supplied-source-file-bytes');assert.equal(d.source.changed,true);
            assert.equal(d.source.leftHash,hash(a));assert.equal(d.source.rightHash,hash(b));
            assert.equal(d.rich.summary.modified,1);
            for(let i=0;i<paths.length;i++)assert.deepEqual(await fs.readFile(paths[i]),Buffer.from(values[i]));
            const same=spawnSync(process.execPath,[cli,paths[0],paths[0],'--left-source',paths[2],'--right-source',paths[2],'--exit-code'],{encoding:'utf8'});
            assert.equal(same.status,0,same.stderr);
            const unknown=path.join(dir,'unknown.html');await fs.writeFile(unknown,layer(a,'<unknown-widget>let x=1;</unknown-widget>'));
            const partial=spawnSync(process.execPath,[cli,paths[0],unknown,'--left-source',paths[2],'--right-source',paths[2],'--exit-code'],{encoding:'utf8'});
            assert.equal(partial.status,2);assert.match(partial.stdout,/partial-opaque/);

        } finally{await fs.rm(dir,{recursive:true,force:true});}
    });
    test('actual kdtree inventory counts every note and SVG; note and SVG edit do not change source',async()=>{
        const root=path.resolve(__dirname,'../../../');
        const raw=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8');
        const src=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const a=inspectEditorHtml(raw,{sourceText:src});
        assert.equal(a.projectionVerified,true,a.warnings.join(';'));
        assert.equal(a.inventory.filter(x=>x.kind==='note').length,24);
        assert.equal(a.inventory.filter(x=>x.kind==='svg').length,21);
        const marked=raw.replace(/(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+/,'$1'+Buffer.from('modified explanation').toString('base64'))
            .replace(/(<svg\b[^>]*id="kd-banner"[^>]*width=")940/,(_,prefix)=>prefix+'941');
        assert.notEqual(marked,raw);
        const d=compareEditorHtml(raw,marked,{leftSource:src,rightSource:src});
        assert.equal(d.source.changed,false);assert.equal(d.projectionsVerified,true);
        const notes=d.rich.changes.filter(x=>x.kind==='note'&&x.type==='modified');
        assert.equal(notes.length,1);
        assert.equal(notes[0].after.notePreview,'modified explanation');
        assert.equal(d.rich.changes.filter(x=>x.kind==='svg'&&x.type==='modified').length,1);
        assert.equal(d.rich.ambiguous.length,0,'distinct exact diagram wrapper subtrees disambiguated');
    });
    test('raw editor markup difference is visible even if semantic inventory and source are unchanged',()=>{
        const L=layer('a\nb','a<br>b'),R=layer('a\nb','a<br/>b');
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,false);assert.equal(d.rich.changes.length,0);
        assert.equal(d.editorMarkupChanged,true);assert.equal(d.unclassifiedMarkupChange,true);
    });
    test('headless semantic diff flags source-context changes on the real kdtree after reconciliation',async()=>{
        const root=path.resolve(__dirname,'../../../'),old=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const raw=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8');
        const current=old.replace('   this.left = null;','   this.left = undefined;');
        const result=reconcileRichLayer(extractEditorInnerHtml(raw),old,current);
        assert.ok(result.html);
        const d=compareEditorHtml(raw,layer(current,result.html),{leftSource:old,rightSource:current});
        assert.equal(d.source.changed,true);assert.equal(d.projectionsVerified,true);
        assert.equal(d.left.counts.note,24);assert.equal(d.right.counts.note,24);
        assert.equal(d.left.counts.svg,21);assert.equal(d.right.counts.svg,21);
        assert.ok(!d.rich.changes.some(x=>x.kind==='note'&&['modified','added','removed'].includes(x.type)));
        assert.ok(d.rich.changes.some(x=>x.kind==='source-line'&&x.after?.id==='L4'));
    });

    test('relative order of distinct zero-source-width annotations is semantic, not source change',()=>{
        const L=layer('x','x'+note('one','one')+svg('two',100));
        const R=layer('x','x'+svg('two',100)+note('one','one'));
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,false);assert.equal(d.rich.summary.orderChanged,2);
        assert.deepEqual(d.rich.changes.map(x=>x.type),['order-changed','order-changed']);
        assert.ok(d.rich.changes.every(x=>x.contentChanged===false&&x.anchorChanged===false));
        const added=compareEditorHtml(L,layer('x','x'+note('new','new')+note('one','one')+svg('two',100)));
        assert.equal(added.rich.summary.added,1);assert.equal(added.rich.summary.orderChanged,0);
    });
    test('rich add/remove inventory is separate from source and does not infer unmatched identity',()=>{
        const L=layer('x','x'+note('remove this','old-note'));
        const R=layer('x','x'+svg('new-diagram',42));
        const d=compareEditorHtml(L,R);
        assert.equal(d.source.changed,false);
        assert.equal(d.rich.summary.added,1);assert.equal(d.rich.summary.removed,1);
        assert.deepEqual(d.rich.changes.map(x=>[x.type,x.kind]).sort(),[['added','svg'],['removed','note']]);
    });

    test('verified source byte ranges and scalar coordinates distinguish supplementary Unicode from UTF-16 projection offsets',()=>{
        const source='😀x\r\nsecond';
        const h=layer(source,'😀x'+note('unicode','u')+'<br/>second');
        const d=inspectEditorHtml(h,{sourceText:source,sourceByteHash:hash(source)});
        assert.equal(d.projectionVerified,true);
        const a=d.inventory.find(x=>x.id==='u').anchor;
        assert.equal(a.column,3); // emoji is two UTF-16 units
        assert.equal(a.projectionUnit,'utf16-code-unit');
        assert.deepEqual(a.sourceStartRange,[3,3]);
        assert.deepEqual(a.sourceByteStartRange,[5,5]); // four UTF-8 bytes for emoji plus x
        assert.deepEqual(a.sourceStartLocation,{line:1,column:2}); // Unicode scalar column
        assert.equal(a.sourceMappingUnique,true);
    });

    test('direct UTF-8 byte/line coordinate scan exactly matches Node scalar encoding, including malformed surrogate evidence',()=>{
        const {sourceCoordinateMap}=require('../lib/semanticRichDiff');
        let seed=0x983f42;const rand=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n;
        const tokens=['a','\0','\r','\n','\r\n','\t','\u007f','\u0080','\u07ff','\u0800','λ','\u2028','\ufeff','\uffff','😀','🦉','\ud800','\udbff','\udc00','\udfff'];
        for(let trial=0;trial<4096;trial++){
            const source=Array.from({length:rand(100)},()=>tokens[rand(tokens.length)]).join('');
            const bytes=new Int32Array(source.length+1).fill(-1);bytes[0]=0;let n=0,at=0;
            for(const char of source){at+=Buffer.byteLength(char,'utf8');n+=char.length;bytes[n]=at;}
            const starts=[0];for(const m of source.matchAll(/\r\n|\r|\n/g))starts.push(m.index+m[0].length);
            const coords=sourceCoordinateMap(source);
            assert.deepEqual(coords.starts,starts);
            assert.deepEqual(coords.bytes,bytes);
            assert.equal(coords.bytes.at(-1),Buffer.byteLength(source,'utf8'));
        }
    });

    test('compact inventory origin boundaries equal independent object map for mixed hidden whitespace, Unicode and CRLF',()=>{
        const {projectionOrigins}=require('../lib/sourceProjection');
        const tokens=['  ','λ','😀','x','\t','\n','\n','\u200d','\u00a0','<','&','\u3000','tail'];
        let seed=0x124c,rand=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n;
        const escape=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        for(let trial=0;trial<96;trial++){
            const pieces=Array.from({length:12+rand(32)},()=>tokens[rand(tokens.length)]),raw=pieces.join(''),source=raw.replace(/\n/g,'\r\n');
            let rawAt=0,markup='',cuts=[];
            for(const [i,piece] of pieces.entries()){
                cuts.push(rawAt);markup+=note('literal','cut'+i)+escape(piece);rawAt+=piece.length;
            }
            const r=inspectEditorHtml('',{sourceText:source,sourceByteHash:hash(source),reviewFragment:markup});
            assert.equal(r.projectionVerified,true,r.warnings.join(';'));
            const po=projectionOrigins(raw),so=projectionOrigins(source);
            for(const [i,at] of cuts.entries()){
                const anchor=r.inventory.find(x=>x.id==='cut'+i).anchor;
                let pos=po.findIndex(o=>o.start>=at);if(pos<0)pos=po.length;
                const range=[pos?so[pos-1].end:0,pos<so.length?so[pos].start:source.length];
                const bytes=range.map(k=>k>0&&k<source.length&&/[\ud800-\udbff]/.test(source[k-1])&&/[\udc00-\udfff]/.test(source[k])?null:Buffer.byteLength(source.slice(0,k)));
                assert.equal(anchor.projectionStart,pos);
                assert.equal(anchor.projectionEnd,pos);
                assert.deepEqual(anchor.sourceStartRange,range);
                assert.deepEqual(anchor.sourceEndRange,range);
                assert.deepEqual(anchor.sourceByteStartRange,bytes);
                assert.deepEqual(anchor.sourceByteEndRange,bytes);
            }
        }
    });

    test('compact inventory supports megabyte source with deterministic distributed rich annotations',()=>{
        const line='\tλ😀 code <&>  \r\n',count=66000,source=line.repeat(count);
        const esc='\tλ😀 code &lt;&amp;&gt;  <br>';
        let fragment='';for(let i=0;i<count;i++)fragment+=esc+(i%4096===0?note('literal','large'+i):'');
        const r=inspectEditorHtml('',{sourceText:source,sourceByteHash:hash(source),reviewFragment:fragment});
        assert.equal(r.projectionVerified,true,r.warnings.join(';'));
        assert.equal(r.inventory.length,Math.ceil(count/4096));
        assert.equal(r.inventory[0].anchor.line,2);
        assert.equal(r.inventory.at(-1).id,'large65536');
        assert.equal(r.inventory.at(-1).anchor.line,65538);
        assert.equal(r.sourceHash,hash(source));
    });

    test('untrusted editor scripts are never evaluated and malformed tags fail closed',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-diff-inert-'));
        try{
            const sentinel=path.join(dir,'must-not-exist');
            // A JS evaluator could write this file. The lexical diff must
            // never run it; script/style/template content is explicitly opaque.
            const hostile='<script>require("node:fs").writeFileSync('+JSON.stringify(sentinel)+',"bad")</script>';
            const item=inspectEditorHtml(layer('code','code'+hostile));
            assert.equal(item.projectionVerified,false);
            assert.ok(item.warnings.some(x=>/never executed|opaque script/.test(x)));
            await assert.rejects(fs.stat(sentinel),e=>e.code==='ENOENT');
            const malformed=inspectEditorHtml(layer('x','x<span '+' '.repeat(100000)));
            assert.equal(malformed.analysisAvailable,false);
            assert.ok(malformed.warnings.some(x=>/unterminated editor tag/.test(x)));
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });

};
